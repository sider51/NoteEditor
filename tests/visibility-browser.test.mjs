import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {browserSession} from '../scripts/browser-session.mjs';
import {openVisibilityFixture,fixture,canvasPixels} from './visibility-fixture.mjs';
const require=createRequire(import.meta.url),{editorGeometry}=require('../.test-dist/editor/geometry');
const {overviewTick,overviewY}=require('../.test-dist/editor/overview');
const {ChartTimeline}=require('../.test-dist/core');
test('M1.1 editing readability and waveform overview', {timeout:60000},async t=>{
 const b=await browserSession();fs.mkdirSync('.artifacts/r1',{recursive:true});
 try{
  await openVisibilityFixture(b);
  await b.evaluate('(()=>{window.__exports=[];const original=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(t=>window.__exports.push(t));return original(blob);};window.addEventListener("pointerdown",e=>window.__pointerY=e.clientY,true);window.addEventListener("pointerup",e=>window.__pointerY=e.clientY,true);return true;})()');
  const settle=()=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  const view=async()=>{await settle();return b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:Number(c.dataset.scale),bottomTick:Number(c.dataset.bottomTick),overview:JSON.parse(c.dataset.overview)};})()');};
  const exported=async()=>{const n=await b.evaluate('window.__exports.length');await b.click('#export');await b.until('window.__exports.length>'+n);return JSON.parse(await b.evaluate('window.__exports.at(-1)'));};
  await t.test('full-song strip follows BPM/audio offset and click seeks the exact delivered coordinate',async()=>{
   const v=await view(),o=v.overview,timeline=new ChartTimeline(fixture().bpms,fixture().scrolls);
   assert.equal(o.wave,true);assert.ok(editorGeometry(v).fieldWidth>1000);assert.ok(o.endTick>=timeline.tickForAudioTime(8,fixture().audioOffsetMs));
   const y=v.y+overviewY(4320,o.height,{start:o.startTick,end:o.endTick}),x=v.x+o.left+o.width/2;
   await b.click('[data-kind="swap"]');await b.pointer('down',x,y);await b.pointer('up',x,y);await settle();
   const delivered=await b.evaluate('window.__pointerY'),tick=overviewTick(delivered-v.y,o.height,{start:o.startTick,end:o.endTick});
   assert.equal(Number(await b.evaluate('document.querySelector("#cursor-tick").textContent')),tick);
   const label=await b.evaluate('document.querySelector("#time").textContent'),[m,s]=label.split(':').map(Number);
   assert.ok(Math.abs(m*60+s-timeline.audioTimeForTick(tick,fixture().audioOffsetMs))<.002);
   const now=await view(),g=editorGeometry(now);assert.ok(Math.abs(g.y(tick)-g.plotHeight/2)<.01);
   assert.deepEqual(await exported(),fixture());assert.equal(await b.evaluate('document.querySelector("#undo").disabled'),true);
  });
  await t.test('drag remains overview navigation outside its column and commits cursor/view without editing notes',async()=>{
   const v=await view(),o=v.overview,range={start:o.startTick,end:o.endTick};
   await b.click('[data-kind="tap"]');
   await b.pointer('down',v.x+o.left+o.width/2,v.y+overviewY(1920,o.height,range));
   await b.pointer('move',v.x+o.left+o.width/2,v.y+overviewY(5760,o.height,range));
   const y=v.y+overviewY(7200,o.height,range);
   await b.pointer('move',v.x+editorGeometry(v).x(2),y);await b.pointer('up',v.x+editorGeometry(v).x(2),y);await settle();
   const tick=overviewTick((await b.evaluate('window.__pointerY'))-v.y,o.height,range);
   assert.equal(Number(await b.evaluate('document.querySelector("#cursor-tick").textContent')),tick);
   assert.deepEqual(await exported(),fixture());assert.equal(await b.evaluate('document.querySelector("#undo").disabled'),true);
   await b.until('document.querySelector("#autosave-status").textContent==="自動保存済み"');
   const snapshot=await b.evaluate('(async()=>{const db=await new Promise(r=>{const q=indexedDB.open("ReInverseNoteEditor",1);q.onsuccess=()=>r(q.result);});const s=await new Promise(r=>{const q=db.transaction("work").objectStore("work").get("current");q.onsuccess=()=>r(q.result);});db.close();return s;})()');
   assert.equal(snapshot.cursorTick,tick);assert.ok(Math.abs(snapshot.bottomTick-(await view()).bottomTick)<.000001);
  });
  await t.test('playhead remains at the follow position with a visible ruler marker',async()=>{
   await b.click('#stop');await b.click('#play');await b.wait(350);await settle();
   const marker=await b.evaluate('(()=>{const c=document.querySelector("canvas"),o=JSON.parse(c.dataset.overview),height=c.getBoundingClientRect().height-32,s=Number(c.dataset.scale),bottom=Number(c.dataset.bottomTick),tick=o.endTick-o.cursorY/o.height*(o.endTick-o.startTick),y=height-(tick-bottom)*s,p=c.getContext("2d").getImageData(38,Math.round(y),1,1).data;return {ratio:y/height,brightness:p[0]};})()');
   assert.ok(Math.abs(marker.ratio-.85)<.005,JSON.stringify(marker));assert.ok(marker.brightness>200,JSON.stringify(marker));
   await b.click('#play');await b.click('#stop');
  });
  await t.test('1920 comparison output and R1 preview keep core positions and stable paused pixels',async()=>{
   const v=await view(),g=editorGeometry(v);await b.click('[data-tool="select"]');
   await b.pointer('down',v.x+20,v.y+g.y(3840));await b.pointer('up',v.x+20,v.y+g.y(3840));await settle();
   assert.equal(await b.evaluate('document.querySelector("#cursor-tick").textContent'),'3840');
   const editor=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/r1/regression-editor.png',Buffer.from(editor.data,'base64'));
   await b.click('#view-mode');await b.until('!!document.querySelector("canvas").dataset.visualTime&&document.querySelector("canvas").dataset.noteArt==="true"&&document.querySelector("canvas").dataset.intro==="1"');await settle();
   const pixels=await canvasPixels(b);await settle();assert.deepEqual(await canvasPixels(b),pixels,'Paused R1 output should be stable after the scene intro');
   const {createFallingPreview}=require('../.test-dist/core'),seconds=new ChartTimeline(fixture().bpms,fixture().scrolls).toSeconds(3840),expected=createFallingPreview(fixture()).frame(seconds).notes.map(n=>({id:n.id,slot:n.slot,head:n.headDistance,tail:n.tailDistance,active:n.active,locked:n.locked}));
   assert.deepEqual(JSON.parse(await b.evaluate('document.querySelector("canvas").dataset.notes')),expected);
   fs.writeFileSync('.artifacts/r1/regression-preview-pixels.json',JSON.stringify(pixels,null,2));
   const clip=await b.evaluate('(()=>{const r=document.querySelector("canvas").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:1};})()');
   const shot=await b.call('Page.captureScreenshot',{format:'png',clip});fs.writeFileSync('.artifacts/r1/regression-preview.png',Buffer.from(shot.data,'base64'));
   await b.click('#view-mode');await b.until('!!document.querySelector("canvas").dataset.overview');
  });
  await t.test('compact desktop and high-DPI layouts keep overview and six input centers separate',async()=>{
   for(const [width,height,dpr] of [[1172,752,1],[1600,1000,2]]){
    await b.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});await settle();
    const v=await view(),g=editorGeometry(v);for(let slot=0;slot<6;slot++)assert.ok(g.x(slot)>46&&g.x(slot)<v.overview.left);
    assert.equal(v.overview.width,g.overviewWidth);assert.ok(v.overview.viewportBottom>=v.overview.viewportTop);
   }
   await b.call('Emulation.setDeviceMetricsOverride',{width:1172,height:185,deviceScaleFactor:1,mobile:false});await settle();
   // The app keeps its own minimum height; explicitly exercise a collapsed canvas.
   await b.evaluate('document.querySelector("canvas").style.height="20px"');
   await b.until('document.querySelector("canvas").getBoundingClientRect().height===20&&!document.querySelector("canvas").dataset.overview');
   assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});
