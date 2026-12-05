import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {browserSession} from '../scripts/browser-session.mjs';
import {selectCanvasNote,placeFloating} from '../scripts/browser-interactions.mjs';
const require=createRequire(import.meta.url);
const {editorGeometry:geometry}=require('../.test-dist/editor/geometry');
const {parseChart,serializeChart,validateChart,ChartTimeline}=require('../.test-dist/core');
const fixture=JSON.parse(fs.readFileSync('public/examples/m1-ramp.json','utf8'));
test('M1 real browser workflows', {timeout:180000},async t=>{
 const b=await browserSession();
 fs.mkdirSync('.artifacts/m1',{recursive:true});
 try{
  const downloads=fs.mkdtempSync(path.join(path.resolve('.artifacts/m1'),'downloads-'));
  await b.call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  const captureExports=()=>b.evaluate('(()=>{window.__exports=[];const original=window.__originalCreateURL??=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(text=>window.__exports.push(text));return original(blob);};return true;})()');
  await captureExports();
  const exported=async()=>{const count=await b.evaluate('window.__exports.length');await b.click('#export');await b.until('window.__exports.length>'+count);return JSON.parse(await b.evaluate('window.__exports.at(-1)'));};
  const open=async(data,name='m1-ramp.json')=>{
   await b.upload('#chart-file',JSON.stringify(data),name);
   if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');
   await b.until('document.querySelector(".filename").textContent.includes('+JSON.stringify(name)+')&&!document.querySelector("dialog").open&&document.querySelector(".app").getAttribute("aria-busy")==="false"');
  };
  const point=async(slot,tick)=>{
   await b.wait(100);
   const view=await b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:Number(c.dataset.scale),bottomTick:Number(c.dataset.bottomTick)};})()');
   const g=geometry(view);return {x:view.x+g.x(slot),y:view.y+g.y(tick),rulerX:view.x+20};
  };
  const tap=async(slot,tick)=>{const p=await point(slot,tick);await b.pointer('down',p.x,p.y);await b.pointer('up',p.x,p.y);await b.wait(60);};
  const keys=(key,options={})=>b.key(key,options);
  await t.test('fixture open, actual download and ramp/extensions roundtrip',async()=>{
   await open(fixture);assert.deepEqual(await exported(),fixture);
   const file=path.join(downloads,'m1-ramp.json');
   for(let i=0;i<40&&!fs.existsSync(file);i++)await b.wait(50);
   assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),fixture);
  });
  await t.test('place/move/delete, Undo and Redo through canvas and keys',async()=>{
   await b.click('[data-kind="tap"]');await tap(2,480);
   let out=await exported();assert.equal(out.notes.length,8);assert.ok(out.notes.some(n=>n.id===8&&n.tick===480));
   await keys('ArrowUp');out=await exported();assert.equal(out.notes.find(n=>n.id===8).tick,720);
   await b.click('#undo');out=await exported();assert.equal(out.notes.find(n=>n.id===8).tick,480);
   await keys('z',{ctrlKey:true,shiftKey:true});out=await exported();assert.equal(out.notes.find(n=>n.id===8).tick,720);
   await b.click('[data-tool="erase"]');await tap(2,720);out=await exported();assert.equal(out.notes.length,7);
  });
  await t.test('drag Hold, two-click Swap, copied pair and pair deletion',async()=>{
   await b.click('[data-kind="hold"]');const a=await point(3,480),z=await point(3,1200);
   await b.pointer('down',a.x,a.y);await b.pointer('move',z.x,z.y);await b.pointer('up',z.x,z.y);
   let out=await exported();assert.ok(out.notes.some(n=>n.type==='hold'&&n.tick===480&&n.endTick===1200));
   await b.click('[data-kind="swap"]');const first=await point(0,480);
   await b.pointer('down',first.x,first.y);await b.pointer('up',first.x,first.y);await b.wait(100);
   assert.equal((await exported()).notes.length,8);
   await tap(5,480);out=await exported();assert.equal(out.notes.length,10);
   await keys('c',{ctrlKey:true});const seek=await point(0,1440);await b.pointer('down',seek.rulerX,seek.y);await b.pointer('up',seek.rulerX,seek.y);
   await keys('v',{ctrlKey:true});await placeFloating(b,0,1440);out=await exported();assert.equal(out.notes.filter(n=>n.type==='swap'&&n.tick===1440).length,2);
   await keys('Delete');out=await exported();assert.equal(out.notes.filter(n=>n.type==='swap'&&n.tick===1440).length,0);
  });
  await t.test('selection addition, mirror, property edits and single-tick nudge',async()=>{
   await selectCanvasNote(b,1,await exported());await b.click('[data-tool="select"]');
   const p=await point(1,1440);await b.pointer('down',p.x,p.y,{modifiers:2});await b.pointer('up',p.x,p.y,{modifiers:2});
   assert.equal(await b.evaluate('document.querySelector("#selection-count").textContent'),'2');
   await b.click('#mirror');assert.equal((await exported()).notes.find(n=>n.id===2).lane,4);
   await b.click('#undo');await selectCanvasNote(b,1,await exported());await b.set('#note-tick',1000);
   await keys('ArrowUp',{altKey:true});assert.equal((await exported()).notes.find(n=>n.id===1).tick,1001);
   const count=await b.evaluate('window.__exports.length');
   await b.evaluate('(()=>{const input=document.querySelector("#note-tick");input.focus();const e=new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true,cancelable:true});input.dispatchEvent(e);return e.defaultPrevented;})()');
   await b.until('window.__exports.length>'+count);
  });
  await t.test('BPM/Scroll table is undoable; imported ramp is preserved and editable',async()=>{
   await b.click('#timing-tab');assert.equal(await b.evaluate('document.querySelector("[aria-label=\\"Scroll 1 倍率\\"]").disabled'),false);
   await b.set('#bpm-tick',7200);await b.set('#bpm-value',180);await b.click('#add-bpm');
   let out=await exported();assert.ok(out.bpms.some(p=>p.tick===7200&&p.bpm===180));
   await b.click('#undo');out=await exported();assert.equal(out.bpms.length,2);assert.deepEqual(out.scrolls,fixture.scrolls);
   await b.set('#scroll-tick',5000);await b.set('#scroll-value',2);await b.click('#add-scroll');assert.match(await b.evaluate('document.querySelector("#status").textContent'),/食い込/);
   assert.deepEqual((await exported()).scrolls,fixture.scrolls);
  });
  let restoredChart;
  await t.test('legacy JSON and MCZ open through M0 conversion',async()=>{
   const legacy={version:2,metadata:{resolution:960,laneCount:7,charter:'test',difficulty:{level:12},audio:{offset:0}},timing:{bpms:[{tick:0,bpm:120}],scrolls:[],timeSignatures:[{tick:0,numerator:4,denominator:4}],stops:[]},notes:[{id:1,tick:960,lane:0,type:'tap',size:1}],events:[]};
   await b.upload('#chart-file',JSON.stringify(legacy),'legacy.json');
   if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');
   await b.until('!!document.querySelector("#convert")');await b.set('#convert-duration',6);await b.click('#convert');
   await b.until('!document.querySelector("dialog").open');
   const out=await exported();assert.equal(out.level,12);assert.equal(out.notes.length,1);
   assert.match(await b.evaluate('document.querySelector("#status").textContent'),/書き出/);
   const Zip=require('jszip'),zip=new Zip();zip.file('1/1.mc',JSON.stringify({name:'MC',BPM:120,notes:[{num:4,LPB:4,block:0,type:1}]}));
   const data=(await zip.generateAsync({type:'nodebuffer'})).toString('base64');
   await b.evaluate('(()=>{const d=new DataTransfer(),input=document.querySelector("#chart-file");d.items.add(new File([Uint8Array.from(atob('+JSON.stringify(data)+'),c=>c.charCodeAt(0))],"pack.mcz"));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
   await b.until('!!document.querySelector("#convert")');await b.set('#convert-duration',6);await b.click('#convert');
   await b.until('document.querySelector(".filename").textContent.includes("pack.json")&&!document.querySelector("dialog").open');
   assert.equal((await exported()).notes.length,1);
   await open(fixture);
  });
  await t.test('IndexedDB autosave, reload offer, restore and exported-state reset',async()=>{
   await b.click('[data-kind="tap"]');await tap(4,2400);
   await b.until('document.querySelector("#autosave-status").textContent==="自動保存済み"');
   restoredChart=await b.evaluate('(async()=>{const db=await new Promise(r=>{const q=indexedDB.open("ReInverseNoteEditor",1);q.onsuccess=()=>r(q.result);});const snapshot=await new Promise(r=>{const q=db.transaction("work").objectStore("work").get("current");q.onsuccess=()=>r(q.result);});db.close();if(!snapshot.dirty)throw new Error("Recovery setup did not create unsaved work");return snapshot.chart;})()');
   await b.navigate();await b.until('document.querySelector("dialog").open&&!!document.querySelector("#restore")');
   await b.click('#restore');await b.until('!document.querySelector("dialog").open');
   await captureExports();assert.deepEqual(await exported(),JSON.parse(serializeChart(parseChart(JSON.stringify(restoredChart)))));await b.until('document.querySelector("#autosave-status").textContent==="自動保存済み"');
   await b.navigate();await b.until('!document.querySelector("#open-chart").disabled');assert.equal(await b.evaluate('document.querySelector("dialog").open'),false);await captureExports();
  });
  await t.test('AudioContext playback follows, pauses, seeks and applies 25-100% rates',async()=>{
   await captureExports();await open(fixture);
   const buffer=new ArrayBuffer(44+48000*8*2),v=new DataView(buffer),txt=(i,s)=>[...s].forEach((c,n)=>v.setUint8(i+n,c.charCodeAt(0)));
   txt(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);txt(8,'WAVE');txt(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);txt(36,'data');v.setUint32(40,buffer.byteLength-44,true);
   for(let i=0;i<48000*8;i++)v.setInt16(44+i*2,Math.sin(i/48000*440*Math.PI*2)*(3000+5000*(.5+.5*Math.sin(i/48000*6))),true);
   const encoded=Buffer.from(buffer).toString('base64');
   await b.evaluate('(()=>{const data=Uint8Array.from(atob('+JSON.stringify(encoded)+'),c=>c.charCodeAt(0)),d=new DataTransfer(),input=document.querySelector("#audio-file");d.items.add(new File([data],"silence.wav",{type:"audio/wav"}));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
   await b.until('document.querySelector(".audio-name").textContent==="silence.wav"&&!document.querySelector("#play").disabled');
   const read=()=>b.evaluate('({time:document.querySelector("#time").textContent,tick:Number(document.querySelector("#cursor-tick").textContent),bottom:Number(document.querySelector("canvas").dataset.bottomTick)})');
   const seconds=value=>{const [m,s]=value.split(':').map(Number);return m*60+s;};
   await b.evaluate('(()=>{window.__clicks=[];window.__anchors=[];const create=AudioContext.prototype.createOscillator,buffer=AudioContext.prototype.createBufferSource;AudioContext.prototype.createBufferSource=function(){const node=buffer.call(this),start=node.start.bind(node);node.start=(when,offset)=>{window.__anchors.push({when,offset,rate:node.playbackRate.value});start(when,offset);};return node;};AudioContext.prototype.createOscillator=function(){const node=create.call(this),start=node.start.bind(node);node.start=when=>{window.__clicks.push({when,anchor:window.__anchors.at(-1)});start(when);};return node;};return true;})()');
   await b.evaluate('(()=>{for(const input of document.querySelectorAll(".transport .check input"))input.click();return true;})()');
   await b.click('#play');await b.wait(450);const moving=await read();assert.ok(seconds(moving.time)>.25);assert.ok(moving.tick>400);assert.ok(moving.bottom> -480);
   await b.click('#play');await b.wait(80);const paused=await read();await b.wait(180);assert.equal((await read()).time,paused.time);
   const p=await point(0,1920);await b.pointer('down',p.rulerX,p.y);await b.pointer('up',p.rulerX,p.y);await b.wait(120);assert.ok(Math.abs(seconds((await read()).time)-.9875)<.003);
   for(const rate of [.25,.5,.75,1]){
    await b.set('#playback-rate',rate);assert.equal(await b.evaluate('document.querySelector("#playback-rate").value'),String(rate));const start=seconds((await read()).time);await b.click('#play');await b.wait(400);await b.click('#play');await b.wait(80);
    const advance=seconds((await read()).time)-start;assert.ok(Math.abs(advance-.4*rate)<.12,'rate '+rate+' advance '+advance);
   }
   const clicks=await b.evaluate('window.__clicks');assert.ok(clicks.length>0);
   const timeline=new ChartTimeline(fixture.bpms,fixture.scrolls),eventTimes=new Set(fixture.notes.map(n=>timeline.audioTimeForTick(n.tick,fixture.audioOffsetMs)));
   for(let tick=0;tick<timeline.toTick(8);tick+=960)eventTimes.add(timeline.audioTimeForTick(tick,fixture.audioOffsetMs));
   for(const click of clicks)assert.ok([...eventTimes].some(time=>Math.abs(click.when-(click.anchor.when+(time-click.anchor.offset)/click.anchor.rate))<1e-7),'click does not use source anchor');
   await b.click('#undo');await b.click('#redo');
   await b.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await b.wait(100);
   const screen=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/m1/editor-1920.png',Buffer.from(screen.data,'base64'));
  });
  await t.test('all 12 Unity charts can open, edit, download and reopen without loss',async()=>{
   await captureExports();
   const root=process.env.UNITY_PROJECT_PATH||'C:/Users/sider/Unity/Projects/Re_Inverse';
   const entries=JSON.parse(fs.readFileSync(path.join(root,'Assets/StreamingAssets/ReInverse/catalog.json'),'utf8')).songs.flatMap(s=>s.charts);
   for(const entry of entries){
    const data=JSON.parse(fs.readFileSync(path.join(root,'Assets/StreamingAssets/ReInverse',entry.path),'utf8')),name=path.basename(entry.path);
    await open(data,name);
    // Add a harmless timing event beyond the existing last tempo marker, then Undo.
    await b.click('#timing-tab');const tick=Math.max(...data.bpms.map(p=>p.tick))+960;
    await b.set('#bpm-tick',tick);await b.set('#bpm-value',data.bpms.toSorted((a,b)=>a.tick-b.tick).at(-1).bpm);await b.click('#add-bpm');
    assert.match(await b.evaluate('document.querySelector("#status").textContent'),/追加/);
    await b.click('#undo');
    assert.deepEqual(await exported(),JSON.parse(serializeChart(parseChart(JSON.stringify(data)))),entry.path+' after undo');
    let expected,editedId,targetTick;
    for(const n of data.notes.slice().sort((a,b)=>a.tick-b.tick||a.id-b.id).slice(0,80).filter(n=>n.type==='tap'||n.type==='trace')){
      for(const delta of [1,-1]){
        const candidate=structuredClone(data),note=candidate.notes.find(x=>x.id===n.id);note.tick+=delta;
        if(!validateChart(candidate).some(i=>i.severity==='error')){expected=candidate;editedId=n.id;targetTick=note.tick;break;}
      }
      if(expected)break;
    }
    assert.ok(expected,entry.path+' has no valid single-tick edit');
    await b.click('.tabs button:first-child');await selectCanvasNote(b,editedId,data);await b.set('#note-tick',targetTick);
    const out=await exported();assert.deepEqual(out,JSON.parse(serializeChart(parseChart(JSON.stringify(expected)))),entry.path+' saved edit');
    await open(out,name);assert.deepEqual(await exported(),out,entry.path+' reopen');
   }
  });
  await t.test('invalid import and empty export block with Tick/message; no browser errors',async()=>{
   await b.upload('#chart-file',JSON.stringify({...fixture,unknownRoot:true}),'bad.json');await b.until('document.querySelector("dialog").open');
   assert.match(await b.evaluate('document.querySelector("#error-list").textContent'),/未対応/);
   await b.evaluate('document.querySelector(".dialog-actions button").click()');
   await b.click('header nav button');await b.click('#export');await b.until('document.querySelector("dialog").open');assert.match(await b.evaluate('document.querySelector("#error-list").textContent'),/ノーツ/);
   await b.evaluate('document.querySelector(".dialog-actions button").click()');
   assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});
