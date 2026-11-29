'use strict';

// The certificate stays on this device. Share only its SHA-256 fingerprint.
async function duelIdentity(){
 const certificate=await RTCPeerConnection.generateCertificate({name:'ECDSA',namedCurve:'P-256'});
 const config={iceServers:PVP_ICE_SERVERS,certificates:[certificate]};
 let fingerprint=certificate.getFingerprints?.().find(f=>f.algorithm==='sha-256')?.value;
 if(!fingerprint){
  const pc=new RTCPeerConnection({certificates:[certificate]});
  try{pc.createDataChannel('identity');fingerprint=(await pc.createOffer()).sdp.match(/^a=fingerprint:sha-256 ([\da-f:]+)\s*$/im)?.[1]}
  finally{pc.close()}
 }
 const pin=(fingerprint||'').replace(/:/g,'').toLowerCase();
 if(!/^[0-9a-f]{64}$/.test(pin))throw Error('Certificate fingerprint unavailable');
 return {pin,config};
}
function duelPeerMatches(dc,pin){
 if(!pin)return true;
 const fingerprints=[...(dc.peerConnection?.remoteDescription?.sdp||'').matchAll(/^a=fingerprint:sha-256 ([\da-f:]+)\s*$/gim)];
 return fingerprints.length>0 && fingerprints.every(m=>m[1].replace(/:/g,'').toLowerCase()===pin);
}

// Each reliable, ordered channel keeps its own last snapshot. Keep the full
// packet for older clients and whenever a patch would take more bytes.
const duelStreams=new WeakMap();
function duelStream(dc){
 let stream=duelStreams.get(dc);
 if(!stream){stream={compact:false,sent:null,received:null};duelStreams.set(dc,stream)}
 return stream;
}
function duelSend(dc,message){
 if(!dc?.open)return false;
 try{
  const stream=duelStream(dc);
  let wire=JSON.stringify(message),next=null;
  if(stream.compact && message.match){
   next=JSON.stringify(message.match).split(',');
   const before=stream.sent;
   if((message.type==='sync'||message.type==='multi-sync') && before?.length===next.length){
    const patch=[];
    for(let i=0;i<next.length;i++){
     const old=before[i],value=next[i];if(old===value)continue;
     let head=0,tail=0,limit=Math.min(old.length,value.length);
     while(head<limit && old[head]===value[head])head++;
     while(tail<limit-head && old[old.length-tail-1]===value[value.length-tail-1])tail++;
     patch.push([i,head,old.length-head-tail,value.slice(head,value.length-tail)]);
    }
    const {match,...header}=message;
    const smaller=JSON.stringify({...header,patch});
    if(smaller.length<wire.length)wire=smaller;
   }
  }
  dc.send(wire);
  if(next)stream.sent=next;
  return true;
 }catch{return false}
}
function duelRead(dc,data){
 if(typeof data!=='string'||data.length>32768)return null;
 const message=JSON.parse(data),stream=duelStream(dc);
 if(!message||typeof message!=='object')return null;
 if(message.type==='hello')stream.compact=message.compact===1;
 if(!['start','multi-start','sync','multi-sync'].includes(message.type))return message;
 if(message.patch){
  if(!stream.received || !Array.isArray(message.patch)||message.patch.length>256)return null;
  const next=stream.received.slice();
  for(const part of message.patch){
   if(!Array.isArray(part)||part.length!==4)return null;
   const [i,pos,removed,text]=part;
   if(!Number.isInteger(i)||i<0||i>=next.length||!Number.isInteger(pos)||!Number.isInteger(removed)||pos<0||removed<0||pos+removed>next[i].length||typeof text!=='string')return null;
   next[i]=next[i].slice(0,pos)+text+next[i].slice(pos+removed);
  }
  const raw=next.join(',');if(raw.length>32768)return null;
  message.match=JSON.parse(raw);stream.received=next;
 }else if(message.match){stream.received=JSON.stringify(message.match).split(',')}
 return message;
}
