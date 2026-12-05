import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {browserSession} from '../scripts/browser-session.mjs';
import {selectCanvasNote,placeFloating} from '../scripts/browser-interactions.mjs';
import {audioFixture} from './visibility-fixture.mjs';
const require=createRequire(import.meta.url),Zip=require('jszip');
const fixture=()=>JSON.parse(fs.readFileSync('public/examples/m1-ramp.json','utf8'));
const settle=b=>b.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
test('M4 shortcuts, palette, history and scaled paste',{timeout:120000},async t=>{
 const b=await browserSession();fs.mkdirSync('.artifacts/m4',{recursive:true});
 try{
  await b.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  const open=async(data=fixture(),name='m4.json')=>{await b.upload('#chart-file',JSON.stringify(data),name);if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');await b.until('!document.querySelector("dialog").open');await settle(b);};
  const captures=()=>b.evaluate('(()=>{window.__exports=[];const original=window.__realURL??=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(t=>window.__exports.push(t));return original(blob);};HTMLAnchorElement.prototype.click=function(){};return true;})()');
  const exported=async()=>{const count=await b.evaluate('window.__exports.length');await b.click('#export');await b.until('window.__exports.length>'+count);return JSON.parse(await b.evaluate('window.__exports.at(-1)'));};
  const captureKey=(id,key,options={})=>b.evaluate('(()=>{const e=document.querySelector("#binding-'+id+'");e.focus();const k=new KeyboardEvent("keydown",{key:'+JSON.stringify(key)+',bubbles:true,cancelable:true,...'+JSON.stringify(options)+'});e.dispatchEvent(k);return k.defaultPrevented;})()');
  const palette=async(query)=>{await b.key('k',{ctrlKey:true});await b.until('!!document.querySelector("#command-query")');await b.set('#command-query',query);};
  const enterPalette=()=>b.evaluate('(()=>{document.querySelector("#command-query").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));return true;})()');
  const shot=async name=>{await settle(b);const r=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/m4/'+name+'.png',Buffer.from(r.data,'base64'));};
  await open();await captures();
  await t.test('remap, collision cancel/confirm, reserved browser keys and persisted reload',async()=>{
   await b.click('#shortcut-settings');await b.click('#binding-pen');assert.equal(await captureKey('pen','g'),true);await b.click('#close-shortcuts');
   await b.key('g');assert.equal(await b.evaluate('document.querySelector("[data-tool=pen]").getAttribute("aria-pressed")'),'true');
   await b.navigate();await b.until('!document.querySelector("dialog").open');await b.key('g');assert.equal(await b.evaluate('document.querySelector("[data-tool=pen]").getAttribute("aria-pressed")'),'true');
   await b.click('#shortcut-settings');assert.match(await b.evaluate('document.querySelector("#binding-pen").textContent'),/G/);
   await b.click('#binding-erase');await captureKey('erase','g');assert.ok(await b.evaluate('!!document.querySelector("#confirm-binding")'));await b.click('#cancel-binding');assert.match(await b.evaluate('document.querySelector("#binding-erase").textContent'),/E/);
   await b.click('#binding-erase');await captureKey('erase','g');await b.click('#confirm-binding');assert.equal(await b.evaluate('document.querySelector("#binding-pen").textContent'),'未割り当て');
   await b.click('#binding-play');assert.equal(await captureKey('play','r',{ctrlKey:true}),false);assert.match(await b.evaluate('document.querySelector(".shortcuts-dialog").textContent'),/標準操作/);
   await b.click('#binding-palette');await captureKey('palette','F2');await b.click('#close-shortcuts');await b.key('k',{ctrlKey:true});assert.equal(await b.evaluate('document.querySelector("dialog").open'),false);await b.key('F2');await b.until('!!document.querySelector("#command-query")');await b.evaluate('(()=>{document.querySelector("dialog").dispatchEvent(new Event("cancel",{cancelable:true}));return true;})()');await b.click('#shortcut-settings');await shot('shortcuts');await b.click('#reset-bindings');await b.click('#close-shortcuts');await b.key('b');assert.equal(await b.evaluate('document.querySelector("[data-tool=pen]").getAttribute("aria-pressed")'),'true');
  });
  await open();await captures();
  await t.test('text input keeps editing keys and configured Save remains available',async()=>{
   await selectCanvasNote(b,1,fixture());
   const prevented=await b.evaluate('(()=>{const e=document.querySelector("#chart-title");e.focus();const k=new KeyboardEvent("keydown",{key:"Delete",bubbles:true,cancelable:true});e.dispatchEvent(k);return k.defaultPrevented;})()');
   assert.equal(prevented,false);assert.equal((await exported()).notes.length,7);
   const savePrevented=await b.evaluate('(()=>{const e=document.querySelector("#chart-title");e.focus();const k=new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true,cancelable:true});e.dispatchEvent(k);return k.defaultPrevented;})()');assert.equal(savePrevented,true);await b.until('window.__exports.length===2');
  });
  await captures();
  await t.test('palette filters partial names, keyboard runs tool and exports through existing download',async()=>{
   await palette('消し');await enterPalette();await b.until('!document.querySelector("dialog").open');assert.equal(await b.evaluate('document.querySelector("[data-tool=erase]").getAttribute("aria-pressed")'),'true');
   await palette('書き出');assert.ok(await b.evaluate('document.querySelector("[data-command=export]")'));await shot('palette');await enterPalette();await b.until('window.__exports.length===1');assert.deepEqual(JSON.parse(await b.evaluate('window.__exports[0]')),fixture());
   await palette('ノーツ');await b.evaluate('(()=>{const e=document.querySelector("#command-query");e.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true,cancelable:true}));return true;})()');assert.equal(await b.evaluate('document.querySelector("#palette-option-1").getAttribute("aria-selected")'),'true');await b.evaluate('(()=>{document.querySelector("dialog").dispatchEvent(new Event("cancel",{cancelable:true}));return true;})()');await b.until('!document.querySelector("dialog").open');
  });
  await t.test('history panel jumps backward and forward across multiple commands',async()=>{
   await selectCanvasNote(b,1,fixture());for(const tick of [1200,1440,1680])await b.set('#note-tick',tick);
   await b.click('#history-tab');assert.equal(await b.evaluate('document.querySelector("#history-panel [aria-current=step]").dataset.historyIndex'),'3');assert.match(await b.evaluate('document.querySelector("#history-panel").textContent'),/960 → Tick 1200/);
   await b.click('[data-history-index="0"]');assert.equal((await exported()).notes.find(n=>n.id===1).tick,960);await b.click('[data-history-index="3"]');assert.equal((await exported()).notes.find(n=>n.id===1).tick,1680);await shot('history');
  });
  await open();await captures();
  await t.test('0.5 paste halves intervals and Hold, retains fresh Swap pair, exports/reopens',async()=>{
   await selectCanvasNote(b,7,fixture());await b.key('a',{ctrlKey:true});await b.key('c',{ctrlKey:true});await b.key('v',{ctrlKey:true,shiftKey:true});await b.until('!!document.querySelector("#stretch-factor")');
   await b.set('#stretch-factor',.5);await shot('stretch');await b.click('#apply-stretch');await b.until('!document.querySelector("dialog").open');await placeFloating(b,0,6000);
   const out=await exported(),added=out.notes.filter(n=>n.id>7);assert.deepEqual(added.map(n=>n.tick),[6000,6240,6480,6480,6720,7680,8520]);assert.equal(added.find(n=>n.type==='hold').endTick,7200);const pair=added.filter(n=>n.type==='swap');assert.equal(pair[0].pair,pair[1].pair);assert.notEqual(pair[0].pair,'A');
   await open(out,'roundtrip.json');assert.deepEqual(await exported(),out);
  });
  await open();await captures();
  await t.test('R1 invalid floating stretch is rejected atomically; saved edits still recover',async()=>{
   await selectCanvasNote(b,1,fixture());await b.click('#copy');await b.click('#stretch-paste');await b.click('#apply-stretch');await placeFloating(b,0,960);
   assert.ok(await b.evaluate('!!document.querySelector("#paste-banner")'));assert.match(await b.evaluate('document.querySelector("#status").textContent'),/同一レーン/);assert.equal((await exported()).notes.length,7);
   await b.key('Escape');await b.set('#note-tick',1200);
   await b.until('document.querySelector("#autosave-status").textContent==="自動保存済み"');await b.navigate();await b.until('!!document.querySelector("#restore")');await b.click('#restore');await b.until('!document.querySelector("dialog").open');await captures();assert.equal((await exported()).notes.find(n=>n.id===1).tick,1200);
  });
  await t.test('package tab histories and redo remain independent after switching',async()=>{
   const one=fixture(),two=fixture(),manifest={id:'m4',title:'M4 package',artist:'Test',audio:'music.wav',charts:[{id:'m4-low',difficulty:'Low',path:'low.json'},{id:'m4-mid',difficulty:'Mid',path:'mid.json'}]};
   const zip=new Zip();zip.file('manifest.json',JSON.stringify(manifest));zip.file('low.json',JSON.stringify(one));zip.file('mid.json',JSON.stringify(two));zip.file('music.wav',audioFixture());const bytes=await zip.generateAsync({type:'base64'});
   await b.evaluate('(()=>{const d=new DataTransfer(),e=document.querySelector("#package-file");d.items.add(new File([Uint8Array.from(atob('+JSON.stringify(bytes)+'),c=>c.charCodeAt(0))],"m4.zip"));e.files=d.files;e.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
   if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');await b.until('!!document.querySelector("[data-difficulty=low]")&&!document.querySelector("dialog").open');
   await selectCanvasNote(b,1,one);await b.set('#note-tick',1200);await b.click('#history-tab');assert.equal(await b.evaluate('document.querySelector("[aria-current=step]").dataset.historyIndex'),'1');
   await b.click('[data-difficulty=mid]');assert.equal(await b.evaluate('document.querySelector("[aria-current=step]").dataset.historyIndex'),'0');
   await selectCanvasNote(b,1,two);await b.set('#note-tick',1440);await b.set('#note-tick',1680);await b.click('#undo');await b.click('#history-tab');assert.equal(await b.evaluate('document.querySelector("[aria-current=step]").dataset.historyIndex'),'1');
   await b.click('[data-difficulty=low]');assert.equal(await b.evaluate('document.querySelectorAll("#history-panel li").length'),2);await b.click('[data-difficulty=mid]');assert.equal(await b.evaluate('document.querySelectorAll("#history-panel li").length'),3);await b.click('[data-history-index="2"]');await b.click('#properties-tab');assert.equal(await b.evaluate('document.querySelector("#note-tick").value'),'1680');
   await palette('MID');assert.ok(await b.evaluate('!!document.querySelector("[data-command=chart-1]")'));await b.evaluate('(()=>{document.querySelector("dialog").dispatchEvent(new Event("cancel",{cancelable:true}));return true;})()');
  });
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});

test('M4 Zen keyboard palette and shortcut settings', {timeout:30000,skip:!fs.existsSync('C:/Program Files/Zen Browser/zen.exe')},async()=>{
 const b=await browserSession('Zen');
 try{
  await b.upload('#chart-file',JSON.stringify(fixture()),'zen-m4.json');await b.until('document.querySelector(".filename").textContent.includes("zen-m4")');
  await b.key('k',{ctrlKey:true});await b.until('!!document.querySelector("#command-query")');await b.set('#command-query','ペン');
  await b.evaluate('(()=>{document.querySelector("#command-query").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));return true;})()');await b.until('!document.querySelector("dialog").open');assert.equal(await b.evaluate('document.querySelector("[data-tool=pen]").getAttribute("aria-pressed")'),'true');
  await b.click('#shortcut-settings');await b.click('#binding-pen');await b.evaluate('(()=>{const e=document.querySelector("#binding-pen");e.focus();e.dispatchEvent(new KeyboardEvent("keydown",{key:"g",bubbles:true,cancelable:true}));return true;})()');await b.click('#close-shortcuts');await b.key('v');await b.key('g');assert.equal(await b.evaluate('document.querySelector("[data-tool=pen]").getAttribute("aria-pressed")'),'true');assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
