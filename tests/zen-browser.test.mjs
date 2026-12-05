import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {browserSession} from '../scripts/browser-session.mjs';
import {selectCanvasNote} from '../scripts/browser-interactions.mjs';
test('M1 Zen editor and Web Audio fallback', {timeout:45000,skip:!fs.existsSync('C:/Program Files/Zen Browser/zen.exe')},async()=>{
 const b=await browserSession('Zen');
 try{
  const data=fs.readFileSync('public/examples/m1-ramp.json','utf8');
  await b.evaluate('(()=>{window.__exports=[];const original=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(t=>window.__exports.push(t));return original(blob);};HTMLAnchorElement.prototype.click=function(){};return true;})()');
  await b.upload('#chart-file',data,'zen.json');
  await b.until('document.querySelector(".filename").textContent.includes("zen.json")');
  await selectCanvasNote(b,1,JSON.parse(data));await b.set('#note-tick',1200);await b.click('#undo');await b.click('#redo');
  await b.click('#export');await b.until('window.__exports.length===1');
  assert.equal((await b.evaluate('JSON.parse(window.__exports[0])')).notes.find(n=>n.id===1).tick,1200);
  const buffer=new ArrayBuffer(44+48000*4*2),v=new DataView(buffer),txt=(i,s)=>[...s].forEach((c,n)=>v.setUint8(i+n,c.charCodeAt(0)));
  txt(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);txt(8,'WAVE');txt(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);txt(36,'data');v.setUint32(40,buffer.byteLength-44,true);
  await b.evaluate('(()=>{const d=new DataTransfer(),input=document.querySelector("#audio-file");d.items.add(new File([Uint8Array.from(atob('+JSON.stringify(Buffer.from(buffer).toString('base64'))+'),c=>c.charCodeAt(0))],"zen.wav",{type:"audio/wav"}));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
  await b.until('document.querySelector(".audio-name").textContent==="zen.wav"&&!document.querySelector("#play").disabled');
  await b.set('#playback-rate',.5);await b.click('#play');await b.wait(600);await b.click('#play');
  const time=await b.evaluate('document.querySelector("#time").textContent'),seconds=Number(time.split(':')[1]);
  assert.ok(seconds>.15&&seconds<.5,time);assert.equal(await b.evaluate('document.querySelector("#playback-rate").value'),'0.5');
  await b.set('#note-tick',1201);
  await b.until('document.querySelector("#autosave-status").textContent==="自動保存済み"');
  await b.navigate();await b.until('!!document.querySelector("#restore")&&document.querySelector("dialog").open');
  await b.click('#restore');await b.until('!document.querySelector("dialog").open');
  assert.equal(await b.evaluate('document.querySelector(".audio-name").textContent'),'zen.wav');
  assert.deepEqual(b.errors,[]);
  fs.writeFileSync('.artifacts/m1/zen-result.json',JSON.stringify({browser:'Zen 1.24.3b',editUndoExport:true,webAudioRate:.5,time,audioRecovery:true},null,2));
 }finally{await b.close();}
});
