import fs from 'node:fs';
export const fixture=()=>JSON.parse(fs.readFileSync('public/examples/m1-ramp.json','utf8'));
export function audioFixture(seconds=8){
 const samples=8000*seconds,b=Buffer.alloc(44+samples*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*2,40);
 for(let i=0;i<samples;i++){const t=i/8000,envelope=.12+.7*Math.pow(.5+.5*Math.sin(t*Math.PI*2*.75),3);b.writeInt16LE(Math.round(Math.sin(t*440*Math.PI*2)*envelope*20000),44+i*2);}return b;
}
export async function openVisibilityFixture(b){
 await b.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await b.upload('#chart-file',JSON.stringify(fixture()),'visibility.json');
 await b.until('document.querySelector(".filename").textContent.includes("visibility.json")');
 const audio=audioFixture().toString('base64');
 await b.evaluate('(()=>{const input=document.querySelector("#audio-file"),d=new DataTransfer();d.items.add(new File([Uint8Array.from(atob('+JSON.stringify(audio)+'),c=>c.charCodeAt(0))],"visibility.wav",{type:"audio/wav"}));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
 await b.until('document.querySelector(".audio-name").textContent==="visibility.wav"&&document.querySelector(".app").getAttribute("aria-busy")==="false"');
 await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
}
export async function canvasPixels(b){
 return b.evaluate('(async()=>{const c=document.querySelector("canvas"),data=c.getContext("2d").getImageData(0,0,c.width,c.height).data,hash=await crypto.subtle.digest("SHA-256",data);return {width:c.width,height:c.height,sha256:[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,"0")).join("")};})()');
}
