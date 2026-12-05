'use strict';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function wave() {
 const rate=48000,length=rate*8,b=new ArrayBuffer(44+length*2),v=new DataView(b),s=(at,t)=>[...t].forEach((x,i)=>v.setUint8(at+i,x.charCodeAt(0)));
 s(0,'RIFF');v.setUint32(4,b.byteLength-8,true);s(8,'WAVE');s(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);s(36,'data');v.setUint32(40,length*2,true);
 for(let i=0;i<length;i++)v.setInt16(44+i*2,Math.round(Math.sin(i/rate*440*Math.PI*2)*5000),true);
 return b;
}
const bytes=wave(),url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
let listener=null;
function frequency(analyser,sampleRate) {
 const signal=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(signal);
 const crossings=[];for(let i=1;i<signal.length;i++)if(signal[i-1]<0&&signal[i]>=0)crossings.push(i-signal[i]/(signal[i]-signal[i-1]));
 if(crossings.length<8)return null;
 return sampleRate*(crossings.length-1)/(crossings.at(-1)-crossings[0]);
}
function event(element,name){return new Promise((resolve,reject)=>{const cleanup=()=>{clearTimeout(timer);element.removeEventListener(name,done);element.removeEventListener('error',error);};const done=()=>{cleanup();resolve();};const error=()=>{cleanup();reject(new Error('Media load/seek failed'));};const timer=setTimeout(()=>{cleanup();reject(new Error(name+' timeout'));},5000);element.addEventListener(name,done,{once:true});element.addEventListener('error',error,{once:true});});}
async function measure() {
 const context=new AudioContext(),analyser=context.createAnalyser(),gain=context.createGain();analyser.fftSize=16384;gain.gain.value=0;analyser.connect(gain).connect(context.destination);await Promise.race([context.resume(),wait(2500).then(()=>{throw new Error('AudioContext resume timeout; state='+context.state);})]).catch(async e=>{await context.close();throw e;});
 const audio=new Audio();audio.preload='auto';const loaded=event(audio,'loadedmetadata');audio.src=url;await loaded;const source=context.createMediaElementSource(audio);source.connect(analyser);
 const report={userAgent:navigator.userAgent,sampleRate:context.sampleRate,preservesPitch:'preservesPitch' in audio,media:[],webAudio:[],seeks:[]};
 try {
  for(const rate of [.25,.5,.75,1]) {
   audio.currentTime=.5;audio.playbackRate=rate;audio.preservesPitch=true;await Promise.race([audio.play(),wait(2500).then(()=>{throw new Error('Media play timeout; AudioContext='+context.state);})]);await wait(700);
   const hz=frequency(analyser,context.sampleRate);report.media.push({rate,hz});audio.pause();
  }
  for(const target of [1.234,3.333,5.123]) {
   const start=performance.now(),seeked=event(audio,'seeked');audio.currentTime=target;await seeked;
   report.seeks.push({target,reported:audio.currentTime,readbackErrorMs:(audio.currentTime-target)*1000,settledMs:performance.now()-start});
  }
  source.disconnect();const buffer=await context.decodeAudioData(bytes.slice(0));
  for(const rate of [.25,.5,.75,1]) {
   const node=context.createBufferSource();node.buffer=buffer;node.playbackRate.value=rate;node.connect(analyser);node.start();await wait(400);
   report.webAudio.push({rate,hz:frequency(analyser,context.sampleRate)});node.stop();node.disconnect();
  }
  return report;
 }finally{audio.pause();audio.removeAttribute('src');audio.load();source.disconnect();analyser.disconnect();gain.disconnect();await context.close();}
}
window.pitchProbe={measure};
document.getElementById('measure').onclick=async()=>{const el=document.getElementById('output');el.textContent='測定中';try{el.textContent=JSON.stringify(await measure(),null,2);}catch(e){el.textContent=String(e);}};
document.getElementById('listen').onclick=async()=>{listener?.pause();listener=new Audio(url);listener.playbackRate=Number(document.getElementById('rate').value);listener.preservesPitch=document.getElementById('pitch').checked;listener.volume=.25;await listener.play();};
document.getElementById('stop').onclick=()=>listener?.pause();
window.addEventListener('pagehide',()=>{listener?.pause();URL.revokeObjectURL(url);});
