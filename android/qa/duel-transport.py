"""Exercise certificate pins and the compact protocol over a browser DTLS channel."""
import json
import queue
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

result = queue.Queue()
test = """
const PVP_ICE_SERVERS=[];
async function run(){
 const [a,b]=await Promise.all([duelIdentity(),duelIdentity()]);
 const left=new RTCPeerConnection(a.config), right=new RTCPeerConnection(b.config);
 try{
  const outgoing=left.createDataChannel('sudoku');
  const incoming=new Promise(resolve=>right.ondatachannel=e=>resolve(e.channel));
  const open=new Promise(resolve=>outgoing.onopen=resolve);
  async function gather(pc,description){
   const done=new Promise(resolve=>pc.onicegatheringstatechange=()=>{
    if(pc.iceGatheringState==='complete')resolve();
   });
   await pc.setLocalDescription(description);await done;return pc.localDescription;
  }
  await right.setRemoteDescription(await gather(left,await left.createOffer()));
  await left.setRemoteDescription(await gather(right,await right.createAnswer()));
  if(!duelPeerMatches({peerConnection:left},b.pin)||duelPeerMatches({peerConnection:left},a.pin))throw Error('remote pin');
  await open;
  const channel=await incoming,receiver={},wire=[],messages=[];
  const sender={open:true,send:data=>{wire.push(data.length);outgoing.send(data)}};
  const done=new Promise(resolve=>channel.onmessage=e=>{
   messages.push(duelRead(receiver,e.data));if(messages.length===2)resolve();
  });
  duelRead(sender,JSON.stringify({type:'hello',compact:1}));
  const group={answers:'0'.repeat(81),mistakes:'0'.repeat(81),score:0,lives:3};
  const match={groups:Array.from({length:4},()=>({...group})),givens:'0'.repeat(81)};
  duelSend(sender,{type:'multi-start',match});
  match.groups[2].answers='7'+'0'.repeat(80);match.groups[2].score=3;
  const update={type:'multi-sync',match};
  duelSend(sender,update);await done;
  if(JSON.stringify(messages[1].match)!==JSON.stringify(match)||wire[1]>=JSON.stringify(update).length||left.sctp.transport.state!=='connected')throw Error('secure compact sync');
  return {ok:true,fullBytes:JSON.stringify(update).length,patchBytes:wire[1]};
 }finally{left.close();right.close()}
}
run().catch(error=>({error:String(error)})).then(value=>fetch('/result',{method:'POST',body:JSON.stringify(value)}));
"""
transport = Path('assets/duel-transport.js').read_text()
page = ('<script>' + transport + '</script><script>' + test + '</script>').encode()

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(page)

    def do_POST(self):
        result.put(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
        self.send_response(204)
        self.end_headers()

with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server, tempfile.TemporaryDirectory() as root:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    chrome = subprocess.Popen(['google-chrome', '--headless', '--no-sandbox', '--disable-gpu',
                               '--disable-features=WebRtcHideLocalIpsWithMdns',
                               '--allow-loopback-in-peer-connection', '--user-data-dir='+root,
                               f'http://127.0.0.1:{server.server_port}/'],
                              stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
    try:
        report = result.get(timeout=30)
        assert report.get('ok'), report
        print(report)
    finally:
        chrome.terminate()
        chrome.wait(timeout=10)
        server.shutdown()
