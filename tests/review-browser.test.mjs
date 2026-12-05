import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {browserSession} from '../scripts/browser-session.mjs';
import {selectCanvasNote,placeFloating} from '../scripts/browser-interactions.mjs';
import {openVisibilityFixture,fixture} from './visibility-fixture.mjs';
const require=createRequire(import.meta.url),{editorGeometry}=require('../.test-dist/editor/geometry'),{createFallingPreview,ChartTimeline,compileChart}=require('../.test-dist/core');
test('R1 production note drawing, editor markers and floating placement',{timeout:120000},async t=>{
 const b=await browserSession();fs.mkdirSync('.artifacts/r1',{recursive:true});
 try{
  await openVisibilityFixture(b);
  const ready=()=>b.until('document.querySelector("canvas").dataset.noteArt==="true"');
  await ready();
  await b.evaluate('(()=>{window.__exports=[];const original=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(t=>window.__exports.push(t));return original(blob);};HTMLAnchorElement.prototype.click=function(){};return true;})()');
  const exported=async()=>{const n=await b.evaluate('window.__exports.length');await b.click('#export');await b.until('window.__exports.length>'+n);return JSON.parse(await b.evaluate('window.__exports.at(-1)'));};
  const open=async(data=fixture())=>{await b.upload('#chart-file',JSON.stringify(data),'r1.json');if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');await b.until('!document.querySelector("dialog").open');await ready();};
  const view=()=>b.evaluate('(()=>{const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,scale:Number(c.dataset.scale),bottomTick:Number(c.dataset.bottomTick)};})()');
  const point=async(slot,tick)=>{await b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');const v=await view(),g=editorGeometry(v);return {x:v.x+g.x(slot),y:v.y+g.y(tick)};};
  const shot=async name=>{const r=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/r1/'+name+'.png',Buffer.from(r.data,'base64'));};
  await t.test('grid offset changes lines, saves in extensions, and reopens without changing notes',async()=>{
   const original=await exported();await b.set('#grid-offset',480);await b.until('document.querySelector("canvas").dataset.gridOffset==="480"');
   const ticks=JSON.parse(await b.evaluate('document.querySelector("canvas").dataset.gridLines'));assert.ok(ticks.length>2);for(const tick of ticks)assert.ok((tick-480)%960===0);
   const out=await exported();assert.equal(out.extensions.noteEditor.gridOffsetTicks,480);assert.deepEqual(out.notes,original.notes);assert.deepEqual(out.bpms,original.bpms);assert.deepEqual(out.scrolls,original.scrolls);await open(out);assert.equal(await b.evaluate('document.querySelector("#grid-offset").value'),'480');await b.set('#grid-offset',0);
  });
  await t.test('pen and dragged Hold ghosts are visible before committing, with actual note artwork',async()=>{
   const before=(await exported()).notes.length;await b.click('[data-kind=trace]');const p=await point(3,1200);await b.pointer('move',p.x,p.y);await b.until('JSON.parse(document.querySelector("canvas").dataset.ghosts)[0]?.type==="trace"');assert.equal((await exported()).notes.length,before);
   await b.click('[data-kind=hold]');const a=await point(3,1200),z=await point(3,2160);await b.pointer('down',a.x,a.y);await b.pointer('move',z.x,z.y);await b.until('JSON.parse(document.querySelector("canvas").dataset.ghosts)[0]?.endTick===2160');await shot('hold-ghost');await b.pointer('up',z.x,z.y);assert.ok((await exported()).notes.some(n=>n.type==='hold'&&n.tick===1200&&n.endTick===2160));await b.click('#undo');
   await b.click('[data-tool=select]');await shot('editor');
   const colors=await b.evaluate('(()=>{const c=document.querySelector("canvas"),p=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let red=0,white=0;for(let i=0;i<p.length;i+=4){if(p[i]>180&&p[i+1]<120&&p[i+2]<140)red++;if(p[i]>230&&p[i+1]>230&&p[i+2]>230)white++;}return {red,white};})()');assert.ok(colors.red>30,JSON.stringify(colors));assert.ok(colors.white>100,JSON.stringify(colors));
  });
  await t.test('Scroll labels show instant/ramp content and click focuses the matching table event',async()=>{
   const data=JSON.parse(await b.evaluate('document.querySelector("canvas").dataset.scrollLabels'));assert.equal(data[0].to,1);assert.deepEqual(data[1],{index:1,tick:4800,endTick:5760,from:1,to:0});
   const v=await view(),g=editorGeometry(v),x=v.x+g.left+g.fieldWidth+15,y=v.y+g.y(4800)+4;await b.pointer('down',x,y);await b.pointer('up',x,y);await b.until('document.querySelectorAll(".scroll-event")[1]?.classList.contains("focused")');
   assert.equal(await b.evaluate('document.activeElement.getAttribute("aria-label")'),'Scroll 1 Tick');await b.set('[aria-label="Scroll 1 倍率"]',-.5);await b.until('JSON.parse(document.querySelector("canvas").dataset.scrollLabels)[1].to===-.5');await b.click('#undo');await b.click('#properties-tab');
  });
  await t.test('normal paste floats, fails out of board, mirrors, confirms once and is one Undo',async()=>{
   await b.key('a',{ctrlKey:true});await b.key('c',{ctrlKey:true});await b.key('v',{ctrlKey:true});await b.until('!!document.querySelector("#paste-banner")');assert.equal((await exported()).notes.length,7);
   await placeFloating(b,5,7200);assert.ok(await b.evaluate('!!document.querySelector("#paste-banner")'));assert.match(await b.evaluate('document.querySelector("#status").textContent'),/6レーン/);
   await b.click('#flip-floating');await shot('floating');await placeFloating(b,5,7200);await b.until('!document.querySelector("#paste-banner")');const out=await exported();assert.equal(out.notes.length,14);assert.equal(out.notes.find(n=>n.id===8).tick,7200);assert.equal(compileChart(out).notes.find(n=>n.id===8).targetSlot,5);await b.click('#undo');assert.equal((await exported()).notes.length,7);
  });
  await t.test('Escape cancels without editing; duplicate placement remains pending until corrected',async()=>{
   const blank=await point(3,4080);await b.pointer('down',blank.x,blank.y);await b.pointer('up',blank.x,blank.y);await selectCanvasNote(b,1,fixture());await b.click('#copy');await b.click('#paste');await b.key('Escape');assert.equal(await b.evaluate('!!document.querySelector("#paste-banner")'),false);assert.equal((await exported()).notes.length,7);
   await b.click('#paste');await placeFloating(b,0,960);assert.ok(await b.evaluate('!!document.querySelector("#paste-banner")'));assert.match(await b.evaluate('document.querySelector("#status").textContent'),/同一レーン/);await placeFloating(b,1,1200);assert.equal((await exported()).notes.length,8);await b.click('#undo');
  });
  await t.test('falling output uses real colors and core V/slots, animates passages and Hold contact',async()=>{
   await b.click('#view-mode');await b.until('document.querySelector("canvas").dataset.noteArt==="true"&&document.querySelector("canvas").dataset.intro==="1"');await b.set('#preview-seek',0);await b.wait(80);await shot('preview');
   const actual=JSON.parse(await b.evaluate('document.querySelector("canvas").dataset.notes')),expected=createFallingPreview(fixture()).frame(0).notes;
   for(const note of actual){const n=expected.find(n=>n.id===note.id);assert.ok(n);assert.equal(note.head,n.headDistance);assert.equal(note.slot,n.slot);}
   await b.click('#play');await b.until('JSON.parse(document.querySelector("canvas").dataset.bursts).some(b=>b.slot===0&&b.age>.03)');await shot('preview-hit');
   await b.until('JSON.parse(document.querySelector("canvas").dataset.displayRails).some(r=>r.slot>0&&r.slot<5&&r.slot%1!==0)');await shot('preview-exchange');
   await b.until('JSON.parse(document.querySelector("canvas").dataset.notes).some(n=>n.id===5&&n.active)');await shot('preview-hold');await b.click('#play');assert.equal(await b.evaluate('document.querySelector("canvas").dataset.artError'),'');
  });
  await t.test('repeat preview mount and responsive edit drawing release without runtime errors',async()=>{
   for(let i=0;i<3;i++){await b.click('#view-mode');await ready();await b.click('#view-mode');await ready();}
   await b.click('#view-mode');await ready();await b.call('Emulation.setDeviceMetricsOverride',{width:1172,height:752,deviceScaleFactor:2,mobile:false});await b.wait(100);await shot('compact-editor');assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});
