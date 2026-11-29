'use strict';
/* Multiplayer board and results. */
const multiOldBoard=pvpBoardHtml;
pvpBoardHtml=function(){
 if(!multi.active||!pvp.match?.format)return multiOldBoard();
 const m=pvp.match,g=m.groups[multiGroup()],selected=pvp.selected,sr=Math.floor(selected/9),sc=selected%9;
 const disabled=m.finished||pvpBeforeStart()||g.lives===0||g.done;
 return '<div class="board" role="group" aria-label="'+multiT('다인전 스도쿠','Multiplayer Sudoku')+'">'+Array.from({length:81},(_,i)=>{
  const row=Math.floor(i/9),col=i%9,given=m.givens[i]!=='0',wrong=!given&&g.answers[i]==='0'&&g.mistakes[i]!=='0';
  const v=given?m.givens[i]:g.answers[i]!=='0'?g.answers[i]:g.mistakes[i];
  const selectedCls=i===selected?' pvp-selected':row===sr||col===sc||Math.floor(row/3)===Math.floor(sr/3)&&Math.floor(col/3)===Math.floor(sc/3)?' pvp-peer':'';
  const note=v==='0'&&multi.notes[i]?'<span class="notes-grid">'+Array.from({length:9},(_,j)=>'<i>'+(multi.notes[i]&(1<<j)?j+1:'')+'</i>').join('')+'</span>':'';
  const classes='cell'+(given?' given':'')+selectedCls+(wrong?' pvp-wrong-entry':!given&&v!=='0'?' pvp-correct':'');
  return '<button type="button" data-action="pvp-cell" data-index="'+i+'" class="'+classes+'" '+(disabled?'disabled':'')+' aria-label="'+multiT('칸','Cell')+' '+(row+1)+'-'+(col+1)+'">'+(v==='0'?note:'<span class="digit">'+v+'</span>')+'</button>';
 }).join('')+'</div>';
};
const multiOldOutcomeCalc=pvpGameOutcome;
pvpGameOutcome=function(){
 if(!multi.active||!pvp.match?.format)return multiOldOutcomeCalc();
 const m=pvp.match;
 if(!m.finished)return null;
 const mine=multiRanking(m).find(row=>row.id===multiGroup());
 return mine.rank!==1?'lose':m.winner===null?'tie':'win';
};
const multiOldArchive=pvpArchiveMatch;
pvpArchiveMatch=function(){
 if(!multi.active||!pvp.match?.format)return multiOldArchive();
 const m=pvp.match;if(!m.finished)return null;
 const id='cduel_'+m.id,team=multiGroup(),my=m.groups[team],op=m.groups.filter((g,i)=>i!==team).reduce((a,b)=>!a||b.score>a.score?b:a,null);
 state.duelPuzzles=state.duelPuzzles||[];
 let puzzle=state.duelPuzzles.find(v=>v.id===id);
 if(!puzzle){puzzle={id,name:multiFormatTitle(m.format)+' '+(PVP_LEVELS[m.level]?.name||''),givens:m.givens,createdAt:Date.now(),updatedAt:Date.now()};state.duelPuzzles.unshift(puzzle)}
 if(!state.progress[id])state.progress[id]={answers:my.answers,notes:{...multi.notes},done:my.done,completedAt:my.done?Date.now():0,updatedAt:Date.now(),hintsUsed:0};
 if(my.done&&!state.history.some(v=>v.id===id))state.history.unshift({id,title:puzzle.name,at:Date.now(),level:'pvp'});
 state.pvpHistory=state.pvpHistory||[];
 if(!state.pvpHistory.some(v=>v.id===m.id))state.pvpHistory.unshift({
  id:m.id,at:Date.now(),opponent:m.format==='team4'?multiT('상대 팀','Opposing team'):m.players.filter(p=>p.team!==team).map(p=>p.name).join(', '),
  level:m.level,score:my.score,otherScore:op?.score||0,result:pvpGameOutcome()==='win'?'승리':pvpGameOutcome()==='tie'?'무승부':'패배',
  soloId:id,reason:m.reason||'',filled:my.correct,total:m.givens.split('').filter(v=>v==='0').length
 });
 state.pvpHistory=state.pvpHistory.slice(0,60);persist();return id;
};
const multiOldSave=pvpSaveResult;
pvpSaveResult=function(){
 if(!multi.active||!pvp.match?.format)return multiOldSave();
 if(multi.saved||!pvp.match.finished)return;
 multi.saved=true;pvpArchiveMatch();
};
const rankLabel=n=>multiT(n+'위','#'+n);
function rankingLines(m){
 return multiRanking(m).map(({id,rank,group})=>{
  const names=m.players.filter(player=>player.team===id).map(player=>player.name).join(' + ');
  return rankLabel(rank)+'  '+names+'   '+group.score+multiT('점',' pts');
 }).join('\n');
}
const multiOldShowOutcome=pvpShowOutcome;
pvpShowOutcome=function(){
 if(!multi.active||!pvp.match?.format)return multiOldShowOutcome();
 const m=pvp.match,group=m.groups[multiGroup()];
 if(!m.finished && !group.outRank)return;
 const key=m.id+(m.finished?':final':':out');
 if(pvp.outcomeShown===key)return;
 pvp.outcomeShown=key;
 const result=m.finished?pvpGameOutcome():'lose';
 const rank=multiRanking(m).find(row=>row.id===multiGroup()).rank;
 $('#pvpOutcomeCard').className='pvp-outcome-card '+result;
 const place=['','1st','2nd','3rd','4th'][rank]||'#'+rank;
 $('#pvpOutcomeTitle').textContent=multiT((m.format==='team4'?'우리 팀 ':'')+rank+'위',(m.format==='team4'?'Your team placed ':'You placed ')+place);
 $('#pvpOutcomeDetail').textContent=m.finished?rankingLines(m):multiT('하트를 모두 썼어요. 남은 경기를 관전할 수 있어요.','You’re out of hearts. You can watch the rest of the match.');
 $('#pvpOutcome [data-action="pvp-solo"]').hidden=!m.finished;
 $('#pvpOutcome [data-action="pvp-outcome-close"]').textContent=m.finished?multiT('결과 보기','View results'):multiT('관전하기','Spectate');
 pvpConfetti(result==='win');
 $('#pvpOutcome').hidden=false;
};
const multiOldResult=pvpResultHtml;
pvpResultHtml=function(){
 if(!multi.active||!pvp.match?.format)return multiOldResult();
 const m=pvp.match;if(!m.finished)return '';
 const g=m.groups[multiGroup()],result=pvpGameOutcome(),word=result==='win'?multiT('승리','Victory'):result==='lose'?multiT('패배','Defeat'):multiT('무승부','Draw');
 return '<div class="pvp-finished"><strong>'+word+'</strong><div class="rank-list">'+escapeHtml(rankingLines(m))+'</div></div><div class="pvp-continue"><button class="primary" data-action="pvp-solo">'+multiT('연습 모드에서 이어 풀기','Continue in Practice mode')+'</button><button class="secondary" data-action="pvp-new">'+multiT('새 대결','New match')+'</button></div>';
};
const multiOldRenderMatch=pvpRenderMatch;
pvpRenderMatch=function(){
 if(!multi.active||!pvp.match?.format)return multiOldRenderMatch();
 const m=pvp.match,team=multiGroup(),me=m.groups[team],ready=!m.finished&&!pvpBeforeStart()&&me.lives>0&&!me.done;
 const total=m.givens.split('').filter(v=>v==='0').length;
 const levelName=PVP_LEVELS[m.level]?.name||m.level;
 const levelLabel=window.SUDOKU_I18N?.translate(levelName)??levelName;
 const ranks=multiRanking(m);
 const scorecards=m.groups.map((g,i)=>{
  const names=m.players.filter(p=>p.team===i).map(p=>escapeHtml(p.name)).join(' + ');
  const label=m.format==='team4'?multiT('팀 ','Team ')+(i+1):names;
  const hit=pvp.lastLifeLoss?.who===i && Date.now()-pvp.lastLifeLoss.at<750?pvp.lastLifeLoss.life:0;
  const rank=ranks.find(row=>row.id===i).rank;
  return '<div class="multi-card '+(hit?'life-hit ':'')+(team===i?'mine':'')+' '+(m.format==='team4'?(i?'red':'blue'):'')+'"><div class="multi-card-top"><strong>'+label+'</strong><b>'+g.score.toLocaleString(window.SUDOKU_LANG==='en'?'en-US':'ko-KR')+' '+multiT('점','pts')+'</b></div>'+(m.format==='team4'?'<small>'+names+'</small>':'')+'<div class="pvp-hearts" role="img" aria-label="'+multiT('남은 하트 '+g.lives+'개',g.lives+(g.lives===1?' heart left':' hearts left'))+'">'+pvpHeartIcons(g.lives,m.maxLives,hit)+'</div><span class="multi-card-progress">'+rankLabel(rank)+' · '+g.correct+'/'+total+'</span></div>';
 }).join('');
 const teamInfo=m.format==='team4'?'<p class="multi-team-info">'+multiT('팀원 두 명이 같은 판과 정답·점수·하트를 공유하며 동시에 풀 수 있습니다.','Both teammates solve the same board at once, sharing answers, points and hearts.')+'</p>':'';
 const digits=Array.from({length:9},(_,i)=>'<button class="key" type="button" data-action="pvp-digit" data-digit="'+(i+1)+'" '+(ready?'':'disabled')+'>'+(i+1)+'</button>').join('');
 return '<div class="pvp-match-heading"><div><span class="minititle">'+multiFormatTitle(m.format)+'</span><h2>'+escapeHtml(levelLabel)+' '+multiT('스도쿠','Sudoku')+'</h2></div><span class="chip">'+(m.finished?multiT('대결 종료','Match over'):multiT('진행 중','In progress'))+'</span></div>'+
 '<div class="pvp-timers"><div class="pvp-timer-card"><span>'+multiT('남은 경기 시간','Match time left')+'</span><strong id="pvpMatchTime">00:00</strong></div><div class="pvp-timer-card move"><span>'+multiT('입력 제한','Move deadline')+'</span><strong id="pvpTurnTime">00:00</strong><div class="pvp-turnbar"><div id="pvpTurnProgress"></div></div></div></div>'+
 '<div class="multi-cards">'+scorecards+'</div>'+teamInfo+'<div class="pvp-board-wrap">'+pvpBoardHtml()+'</div>'+pvpResultHtml()+
 '<div class="pvp-numberpad">'+digits+'</div><div class="pvp-btnrow"><button class="tool" data-action="pvp-erase" '+(ready?'':'disabled')+'>'+multiT('지우기','Erase')+'</button><button class="tool '+(pvp.noteMode?'active':'')+'" data-action="pvp-note" '+(ready?'':'disabled')+'>'+multiT('메모','Notes')+' '+(pvp.noteMode?multiT('켜짐','On'):multiT('꺼짐','Off'))+'</button><button class="tool" data-action="pvp-leave">'+(m.finished?multiT('연결 종료','Disconnect'):multiT('나가기','Leave'))+'</button></div>';
};
const multiOldClocks=pvpClocks;
pvpClocks=function(){
 if(!multi.active||!pvp.match?.format)return multiOldClocks();
 if(state.view!=='pvp')return pvpHideCountdown();
 const m=pvp.match,g=m.groups[multiGroup()];if(!g)return;
 const now=pvpMatchNow(),pre=now<m.startedAt,left=m.finished?0:pre?m.endAt-m.startedAt:m.endAt-now;
 const turn=m.finished||g.done||g.lives===0?0:pre?m.turnMs:g.deadline-now;
 const a=$('#pvpMatchTime'),b=$('#pvpTurnTime'),bar=$('#pvpTurnProgress');
 if(a)a.textContent=pvpFmtTime(left);if(b)b.textContent=pvpFmtTime(turn);
 if(bar)bar.style.width=Math.max(0,Math.min(100,100*turn/m.turnMs))+'%';
 pvpUpdateCountdown();
};
const multiOldLeave=pvpLeaveMatch;
pvpLeaveMatch=function(){
 if(!multi.active||!pvp.match?.format)return multiOldLeave();
 const m=pvp.match;
 if(!m.finished){
  if(multi.host){
   multiEliminate(m,multiGroup());
   multiEnd(multiT('방장이 나갔습니다.','Host left.'));
  }else{
   multiWire(pvp.dc,{type:'multi-forfeit'});multiEliminate(m,multiGroup());m.finished=true;m.reason=multiT('대결에서 나갔습니다.','You left.');m.winner=multiScoreWinner(m);pvpSaveResult();pvpRender();pvpShowOutcome();
  }
 }
 const peer=pvp.peer;setTimeout(()=>{if(pvp.match===m&&pvp.peer===peer)pvpStopTransport(true)},350);
};
const multiOldSolo=pvpSoloContinue;
pvpSoloContinue=function(id=null){
 if(!multi.active||!pvp.match?.format)return multiOldSolo(id);
 const solo=id||(pvp.match?.finished?pvpArchiveMatch():null);
 if(!solo||!getPuzzle(solo)){notify(multiT('이어 풀 문제를 찾을 수 없습니다.','Cannot find the duel puzzle.'));return}
 pvpHideOutcome();openGame(solo,'normal');
};
const multiStyle=document.createElement('style');
multiStyle.textContent='.multi-format{margin:0 0 14px}.multi-format small{display:block;margin:6px 0 0;color:#8490a4}.multi-lobby-roster{margin-top:14px;padding:15px;border:1px solid #d9e5f5;border-radius:14px;background:#f5f8fe}.multi-roster-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:7px;margin:10px 0}.multi-roster-grid span{padding:10px;background:#fff;border:1px solid #dde6f6;border-radius:9px;font-size:12px;font-weight:750}.multi-lobby-roster p{font-size:12px;color:#6881a4}.multi-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:8px;margin:14px 0}.multi-card{min-width:0;background:#f7faff;border:1px solid #dce5f5;padding:11px;border-radius:12px}.multi-card.mine{box-shadow:inset 0 0 0 2px #8baafb;background:#f0f5ff}.multi-card.blue{border-left:4px solid #427eef}.multi-card.red{border-left:4px solid #f07272}.multi-card-top{display:flex;justify-content:space-between;gap:6px;font-size:12px}.multi-card-top strong{overflow-wrap:anywhere}.multi-card-top b{white-space:nowrap;color:#4b6eb7}.multi-card small{display:block;font-size:11px;color:#798ba5;margin-top:6px;overflow-wrap:anywhere}.multi-card-hearts{font-size:16px;margin:9px 0 4px}.multi-card-progress{font-size:11px;color:#7184a4}.multi-team-info{font-size:12px;color:#4973b5;margin:6px 0 13px}@media(max-width:460px){.multi-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.multi-card{padding:8px}.multi-card-top{display:block}.multi-card-top b{display:block;margin-top:4px}}';
document.head.appendChild(multiStyle);
