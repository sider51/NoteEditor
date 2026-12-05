import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {browserSession} from '../scripts/browser-session.mjs';
import {selectCanvasNote} from '../scripts/browser-interactions.mjs';
const base={format:'re-inverse-2d',version:2,resolution:960,laneCount:6,durationSeconds:8,bpms:[{tick:0,bpm:120}],scrolls:[{tick:0,speed:1}],notes:[{id:1,tick:2400,lane:0,type:'tap'}],extensions:{opaque:{keep:[1,null]}}};
test('M2 Scroll UI and falling preview', {timeout:120000},async t=>{
 const b=await browserSession();fs.mkdirSync('.artifacts/m2',{recursive:true});
 try{
  await b.call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:path.resolve('.artifacts/m2/downloads')});
  await b.evaluate('(()=>{window.__exports=[];const original=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(t=>window.__exports.push(t));return original(blob);};return true;})()');
  let fileIndex=0;
  const open=async chart=>{const name='m2-'+fileIndex+++'.json';await b.upload('#chart-file',JSON.stringify(chart),name);if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');await b.until('document.querySelector(".filename").textContent.includes('+JSON.stringify(name)+')&&!document.querySelector("dialog").open&&document.querySelector(".app").getAttribute("aria-busy")==="false"');await b.click('#timing-tab');};
  const exported=async()=>{const count=await b.evaluate('window.__exports.length');await b.click('#export');await b.until('window.__exports.length>'+count);return JSON.parse(await b.evaluate('window.__exports.at(-1)'));};
  const range=async(preset,start=960,end=2880)=>{await b.click('#begin-range');await b.set('#range-start',start);await b.set('#range-end',end);await b.set('#range-preset',preset);};
  await t.test('ramp create/edit/delete, invalid edit rejection and JSON reopen',async()=>{
   await open(base);await b.set('#scroll-tick',960);await b.set('#scroll-value',2);await b.set('#new-scroll-mode','true');await b.set('#new-scroll-end',1920);await b.set('#new-scroll-easing','inQuad');await b.click('#add-scroll');
   let out=await exported();assert.deepEqual(out.scrolls[1],{tick:960,speed:2,endTick:1920,easing:'inQuad'});
   await b.set('[aria-label="Scroll 1 終了Tick"]',2400);await b.set('[aria-label="Scroll 1 easing"]','outQuad');
   await b.set('[aria-label="Scroll 1 倍率"]',11);assert.equal(await b.evaluate('document.querySelector("[aria-label=\\"Scroll 1 倍率\\"]").value'),'2');
   out=await exported();await open(out);assert.equal((await exported()).scrolls[1].endTick,2400);
   await b.set('[aria-label="Scroll 1 種類"]','instant');assert.deepEqual((await exported()).scrolls[1],{tick:960,speed:2});await b.click('#undo');
   await b.click('[aria-label="Scroll 1 を削除"]');assert.equal((await exported()).scrolls.length,1);await b.click('#undo');assert.equal((await exported()).scrolls[1].easing,'outQuad');
  });
  await t.test('curve endpoint verification for three easings and cancellation',async()=>{
   await open(base);await range('custom',0,960);await b.set('#range-from',1);await b.set('#range-target',2);await b.click('#frame-range');
   for(const [ease,value]of [['linear',.75],['inQuad',2/3],['outQuad',5/6]]){
    await b.set('#range-easing',ease);
    const v=await b.evaluate('Number(document.querySelector(".curve-end").dataset.proposedV)');
    assert.ok(Math.abs(v-value)<1e-10,ease+' '+v);
    assert.match(await b.evaluate('document.querySelector("[data-curve=\\"visual\\"] path.proposal").getAttribute("d")'),/ C/);
   }
   await b.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await b.wait(100);await b.click('#frame-range');
   await b.evaluate('document.querySelector(".scroll-curves").scrollIntoView({block:"start"})');await b.wait(60);
   const shot=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/m2/range-curves.png',Buffer.from(shot.data,'base64'));
   await b.click('#cancel-range');assert.deepEqual(await exported(),base);
  });
  await t.test('four presets and custom, stop warning, flat V, one-tick disclosure and atomic Undo',async()=>{
   for(const preset of ['decelerate','stop','accelerate','normal','custom']){
    await open(base);await range(preset);
    if(preset==='custom'){await b.set('#range-from',-1);await b.set('#range-target',2);}
    if(preset==='accelerate'||preset==='custom')assert.match(await b.evaluate('document.querySelector(".range-editor").textContent'),/Tick 960.*瞬時変更.*Tick 961.*＋1 tick/s);
    if(preset==='stop'){
     await b.click('#frame-range');assert.ok(await b.evaluate('!!document.querySelector("[data-warning=\\"stop-congregation\\"]")'));
     const d=await b.evaluate('document.querySelector("[data-curve=\\"visual\\"] path.proposal").getAttribute("d")');
     const nums=d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number),ys=[nums[1],nums[3],nums[5],nums[7]];assert.ok(Math.max(...ys)-Math.min(...ys)<1e-8,d);
    }
    await b.click('#apply-range');const after=await exported();
    if(preset==='accelerate'||preset==='custom')assert.equal(after.scrolls.find(s=>s.endTick===2880).tick,961);
    await b.click('#undo');assert.deepEqual(await exported(),base,preset+' undo');await b.click('#redo');assert.deepEqual(await exported(),after,preset+' redo');
   }
  });
  await t.test('crossing ramp requires explicit expansion; curve drag selects range',async()=>{
   const chart={...base,scrolls:[{tick:960,speed:2,endTick:2880,easing:'inQuad'}]};
   await open(chart);await range('stop',1200,1920);
   assert.equal(await b.evaluate('document.querySelector("#apply-range").disabled'),true);await b.click('#expand-range');
   assert.equal(await b.evaluate('document.querySelector("#range-start").value'),'960');assert.equal(await b.evaluate('document.querySelector("#range-end").value'),'2880');
   await b.click('#cancel-range');assert.deepEqual(await exported(),chart);
   const r=await b.evaluate('(()=>{const r=document.querySelector("[data-curve=\\"speed\\"]").getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};})()');
   await b.pointer('down',r.x+r.width*.25,r.y+r.height*.5);await b.pointer('move',r.x+r.width*.6,r.y+r.height*.5);await b.pointer('up',r.x+r.width*.6,r.y+r.height*.5);await b.until('!!document.querySelector("#range-start")');
   assert.ok(Number(await b.evaluate('document.querySelector("#range-end").value'))>Number(await b.evaluate('document.querySelector("#range-start").value')));
   await b.click('#cancel-range');
  });
  await t.test('stop/reverse/ramp fixture plays in read-only falling mode with Swap snapshots',async()=>{
   const fixture=JSON.parse(fs.readFileSync('public/examples/m2-scroll.json','utf8'));await open(fixture);await b.click('#view-mode');
   await b.set('#preview-seek',1920);await b.wait(100);
   const notes=()=>b.evaluate('JSON.parse(document.querySelector("canvas").dataset.notes)');
   assert.ok(Math.abs((await notes()).find(n=>n.id===4).head)<1e-10);
   await b.set('#preview-seek',2200);await b.wait(80);assert.equal((await notes()).find(n=>n.id===4).head,0);assert.equal((await notes()).find(n=>n.id===4).slot,5);
   await b.set('#preview-seek',4000);await b.wait(80);const before=(await notes()).find(n=>n.id===6).head;await b.set('#preview-seek',4500);await b.wait(80);assert.ok((await notes()).find(n=>n.id===6).head>before);
   await b.set('#preview-seek',960);await b.wait(80);assert.equal((await notes()).find(n=>n.id===1).locked,true);assert.equal((await notes()).find(n=>n.id===1).slot,0);
   await b.key('Delete');assert.equal(await b.evaluate('document.querySelector(".panel-body").disabled'),true);assert.deepEqual(await exported(),fixture);
   const bytes=new ArrayBuffer(44+48000*8*2),v=new DataView(bytes),text=(i,s)=>[...s].forEach((c,n)=>v.setUint8(i+n,c.charCodeAt(0)));
   text(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,bytes.byteLength-44,true);
   await b.evaluate('(()=>{const d=new DataTransfer(),input=document.querySelector("#audio-file");d.items.add(new File([Uint8Array.from(atob('+JSON.stringify(Buffer.from(bytes).toString('base64'))+'),c=>c.charCodeAt(0))],"m2.wav",{type:"audio/wav"}));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
   await b.until('document.querySelector(".audio-name").textContent==="m2.wav"');
   await b.set('#preview-seek',4000);await b.wait(80);const old=(await notes()).find(n=>n.id===6).head;await b.click('#play');await b.wait(240);await b.click('#play');await b.until('Number(document.querySelector("canvas").dataset.tick)>4001');assert.ok((await notes()).find(n=>n.id===6).head>old,JSON.stringify({old,now:(await notes()).find(n=>n.id===6).head,state:await b.evaluate('({tick:document.querySelector("canvas").dataset.tick,time:document.querySelector("#time").textContent,play:document.querySelector("#play").textContent,status:document.querySelector("#status").textContent})')}));
   await b.click('#view-mode');await b.click('.tabs button:first-child');await selectCanvasNote(b,6,fixture);await b.click('#view-mode');
   await b.click('#play');await b.wait(120);await b.click('#play');await b.wait(50);
   const time=await b.evaluate('document.querySelector("#time").textContent'),parts=time.split(':').map(Number),seconds=parts[0]*60+parts[1];
   assert.ok(seconds>=3.5&&seconds<4,'play did not start at selected note cursor: '+time);
   const shot=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/m2/falling-preview.png',Buffer.from(shot.data,'base64'));
   await b.click('#view-mode');await b.wait(80);
   const visible=await b.evaluate('(()=>{const c=document.querySelector("canvas"),tick=Number(document.querySelector("#cursor-tick").textContent),bottom=Number(c.dataset.bottomTick),top=bottom+(c.getBoundingClientRect().height-32)/Number(c.dataset.scale);return tick>=bottom&&tick<=top;})()');
   assert.equal(visible,true,'shared cursor must remain visible when leaving preview');
   assert.deepEqual(await exported(),fixture);assert.deepEqual(b.errors,[]);
  });
  await t.test('cursor playback respects positive offsets and silent negative lead-in',async()=>{
   for(const offset of [-500,500]){
    await open({...base,audioOffsetMs:offset});await b.click('#view-mode');
    await b.click('#play');await b.wait(180);await b.click('#play');await b.wait(40);
    const tick=await b.evaluate('Number(document.querySelector("canvas").dataset.tick)');
    assert.ok(tick>0&&tick<900,'offset '+offset+' skipped cursor: '+tick);
    if(offset<0)assert.match(await b.evaluate('document.querySelector(".preview-readout").textContent'),/音源開始前/);
    await b.click('#view-mode');
   }
   await b.click('#view-mode');await b.set('#preview-seek',15360);await b.click('#play');
   assert.match(await b.evaluate('document.querySelector("#status").textContent'),/音源の終端/);
   assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});
