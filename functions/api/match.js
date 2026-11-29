// Cloudflare Pages Function. All matchmaking state lives in the MATCH_DB D1 binding.
// This endpoint is never used for friend-code invitations. Game data travels via WebRTC.
const DEFAULT_TTL = 45000;
const PAIRED_TTL = 120000;
const VALID_PEER = /^[A-Za-z0-9_-]{3,100}$/;
const VALID_TOKEN = /^[0-9a-f]{8}-[0-9a-f-]{27,40}$/i;

function json(data, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
function ensureOrigin(request) {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}
let initialized=false;
async function init(db) {
  if(initialized)return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS sudoku_match_queue (
    token TEXT PRIMARY KEY,
    peer_id TEXT NOT NULL UNIQUE,
    player_name TEXT NOT NULL,
    state TEXT NOT NULL,
    matched_token TEXT,
    matched_peer_id TEXT,
    matched_name TEXT,
    role TEXT,
    room TEXT,
    host_ready INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS sudoku_match_waiting_idx ON sudoku_match_queue (state, expires_at)').run();
  initialized=true;
}
let lastCleanup=0;
async function expire(db, now) {
  if(now-lastCleanup<60000)return;
  await db.prepare("DELETE FROM sudoku_match_queue WHERE state IN ('waiting','paired') AND expires_at <= ?").bind(now).run();
  lastCleanup=now;
}
function asPair(row) {
  return { type: 'pair', role: row.role, peerId: row.matched_peer_id, name: row.matched_name, room: row.room };
}
async function pairWaiting(db, token, now) {
  const room = crypto.randomUUID();
  // Use one atomic statement so simultaneous polls cannot claim the same waiting player.
  await db.prepare(`WITH
    player AS MATERIALIZED (
      SELECT token, peer_id, player_name FROM sudoku_match_queue
      WHERE token=? AND state='waiting' AND expires_at>?
    ),
    opponent AS MATERIALIZED (
      SELECT token, peer_id, player_name FROM sudoku_match_queue
      WHERE state='waiting' AND expires_at>? AND token<>(SELECT token FROM player)
      ORDER BY created_at, token LIMIT 1
    )
    UPDATE sudoku_match_queue SET
      state='paired',
      role=CASE WHEN token=(SELECT token FROM player) THEN 'guest' ELSE 'host' END,
      matched_token=CASE WHEN token=(SELECT token FROM player) THEN (SELECT token FROM opponent) ELSE (SELECT token FROM player) END,
      matched_peer_id=CASE WHEN token=(SELECT token FROM player) THEN (SELECT peer_id FROM opponent) ELSE (SELECT peer_id FROM player) END,
      matched_name=CASE WHEN token=(SELECT token FROM player) THEN (SELECT player_name FROM opponent) ELSE (SELECT player_name FROM player) END,
      room=?, host_ready=0, expires_at=?
    WHERE EXISTS (SELECT 1 FROM opponent)
      AND token IN (SELECT token FROM player UNION ALL SELECT token FROM opponent)`)
    .bind(token, now, now, room, now + PAIRED_TTL).run();
}
async function join(db, body) {
  const peerId = typeof body?.peerId === 'string' ? body.peerId : '';
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 20) : '';
  if (!VALID_PEER.test(peerId)) return json({ error: '유효하지 않은 연결 ID입니다.' }, 400);
  const now = Date.now();
  await expire(db, now);
  const token = crypto.randomUUID();
  const inserted = await db.prepare(`INSERT INTO sudoku_match_queue
    (token, peer_id, player_name, state, expires_at, created_at)
    VALUES (?, ?, ?, 'waiting', ?, ?) ON CONFLICT(peer_id) DO UPDATE SET
    token=excluded.token, player_name=excluded.player_name, state='waiting', expires_at=excluded.expires_at,
    created_at=excluded.created_at, matched_token=NULL, matched_peer_id=NULL, matched_name=NULL, role=NULL, room=NULL, host_ready=0
    WHERE sudoku_match_queue.expires_at<=excluded.created_at RETURNING token`)
    .bind(token, peerId, name || '플레이어', now + DEFAULT_TTL, now).first();
  if (!inserted) return json({ error: '이미 대기열에 등록된 연결입니다.' }, 409);
  await pairWaiting(db, token, now);
  return json({ type: 'waiting', token });
}
async function status(db, token) {
  if (!VALID_TOKEN.test(token)) return json({ error: '잘못된 대기열 토큰입니다.' }, 400);
  const now = Date.now();
  const row = await db.prepare(`SELECT q.state,q.role,q.matched_peer_id,q.matched_name,q.room,q.host_ready,q.expires_at,
    host.host_ready AS partner_ready FROM sudoku_match_queue q LEFT JOIN sudoku_match_queue host
    ON q.role='guest' AND host.token=q.matched_token AND host.matched_token=q.token
    WHERE q.token=? AND q.expires_at>?`)
    .bind(token, now).first();
  if (!row) return json({ error: '대기열 등록이 만료되었습니다.' }, 410);
  if (row.state === 'paired') {
    if (row.role === 'host') {
      if(!row.host_ready)await db.prepare("UPDATE sudoku_match_queue SET host_ready=1 WHERE token=? AND state='paired' AND host_ready=0")
        .bind(token).run();
      return json(asPair(row));
    }
    if (!row.partner_ready) return json({ type: 'waiting' });
    return json(asPair(row));
  }
  if(row.expires_at-now<15000){
    await db.prepare("UPDATE sudoku_match_queue SET expires_at=? WHERE token=? AND state='waiting' AND expires_at<=?")
      .bind(now+DEFAULT_TTL,token,now+15000).run();
    await pairWaiting(db,token,now);
  }
  return json({ type: 'waiting' });
}
async function leave(db, token) {
  if (!VALID_TOKEN.test(token)) return json({ error: '잘못된 대기열 토큰입니다.' }, 400);
  const row = await db.prepare('SELECT * FROM sudoku_match_queue WHERE token=?').bind(token).first();
  if (row?.state === 'paired' && row.matched_token) {
    await db.prepare(`UPDATE sudoku_match_queue SET state='waiting', role=NULL,
      matched_token=NULL, matched_peer_id=NULL, matched_name=NULL, room=NULL, expires_at=?
      WHERE token=? AND state='paired' AND matched_token=?`)
      .bind(Date.now() + DEFAULT_TTL, row.matched_token, token).run();
  }
  await db.prepare('DELETE FROM sudoku_match_queue WHERE token=?').bind(token).run();
  return json({ ok: true });
}
async function handler(context) {
  const { request, env } = context;
  if (!ensureOrigin(request)) return json({ error: '요청 출처가 일치하지 않습니다.' }, 403);
  if (!env.MATCH_DB) return json({ error: 'Cloudflare D1 바인딩 MATCH_DB가 필요합니다.', code: 'DB_NOT_CONFIGURED' }, 503);
  try {
    const db = env.MATCH_DB;
    if (request.method === 'GET') {
      const u = new URL(request.url);
      if (u.searchParams.get('health') === '1') return json({ ok: true, service: 'sudoku-pages-matchmaker' });
      if (u.searchParams.get('count') === '1') {
        const cache=globalThis.caches?.default;
        const key=new Request(new URL('/api/match?count=1',u.origin));
        const cached=cache&&await cache.match(key);
        if(cached)return json(await cached.json());
        await init(db);
        const row=await db.prepare("SELECT COUNT(*) AS waiting FROM sudoku_match_queue WHERE state='waiting' AND expires_at>?").bind(Date.now()).first();
        const data={waiting:row.waiting};
        if(cache)context.waitUntil(cache.put(key,Response.json(data,{headers:{'Cache-Control':'public, max-age=15'}})));
        return json(data);
      }
      await init(db);
      return await status(db, u.searchParams.get('token') || '');
    }
    if (request.method === 'POST') {
      if (Number(request.headers.get('content-length') || 0) > 2048) return json({ error: '요청 크기 초과' }, 413);
      let data;
      try { data = await request.json(); } catch { return json({ error: 'JSON 형식이 올바르지 않습니다.' }, 400); }
      if (data?.action === 'join' || data?.action === 'leave') await init(db);
      if (data?.action === 'join') return await join(db, data);
      if (data?.action === 'leave') return await leave(db, data.token);
      return json({ error: '지원하지 않는 요청입니다.' }, 400);
    }
    return json({ error: '지원하지 않는 메서드입니다.' }, 405);
  } catch (error) {
    console.error('Matchmaking D1 error', error);
    return json({ error: '매칭 서버에서 오류가 발생했습니다.', code: 'MATCH_SERVER_ERROR' }, 500);
  }
}
export const onRequestGet = handler;
export const onRequestPost = handler;