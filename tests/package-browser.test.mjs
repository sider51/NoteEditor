import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {browserSession} from '../scripts/browser-session.mjs';
import {selectCanvasNote} from '../scripts/browser-interactions.mjs';
const require=createRequire(import.meta.url),Zip=require('jszip');
const {parseChart,ChartTimeline}=require('../.test-dist/core');
const chart=(notes,extra={})=>({format:'re-inverse-2d',version:2,resolution:960,laneCount:6,durationSeconds:6,bpms:[{tick:0,bpm:120}],notes,...extra});
const low=chart([{id:1,tick:960,lane:0,type:'tap'},{id:2,tick:1920,lane:1,type:'hold',endTick:2880}],{extensions:{opaque:{keep:[1,null,'x']}}});
const mid=chart([{id:1,tick:1001,lane:2,type:'trace'},{id:2,tick:1920,lane:0,type:'swap',pair:'a'},{id:3,tick:1920,lane:5,type:'swap',pair:'a'}],{bpms:[{tick:0,bpm:150}]});
const manifest={id:'fixture',title:'Package fixture',artist:'Test artist',audio:'music.wav',charts:[{id:'fixture-low',difficulty:'Low',path:'low.json'},{id:'fixture-mid',difficulty:'Mid',path:'mid.json'}]};
function wav(seconds=6){
 const out=Buffer.alloc(44+8000*seconds*2);out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVE',8);out.write('fmt ',12);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(8000,24);out.writeUInt32LE(16000,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(out.length-44,40);return out;
}
const audio=wav();
const fixtureFiles=(m=manifest)=>[{path:m.id+'/manifest.json',data:Buffer.from(JSON.stringify(m))},{path:m.id+'/low.json',data:Buffer.from(JSON.stringify(low))},{path:m.id+'/mid.json',data:Buffer.from(JSON.stringify(mid))},{path:m.id+'/music.wav',data:audio},{path:m.id+'/readme.txt',data:Buffer.from('Preserve extra package files.')}];

test('M3 package, inspector, metadata, validation and calibration', {timeout:150000},async t=>{
 const b=await browserSession();fs.mkdirSync('.artifacts/m3',{recursive:true});
 const downloads=fs.mkdtempSync(path.resolve('.artifacts/m3/downloads-'));
 try{
  await b.call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await b.call('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  const captures=()=>b.evaluate('(()=>{window.__exports=[];window.__packages=[];const original=window.__realURL??=URL.createObjectURL;URL.createObjectURL=blob=>{if(blob.type==="application/json")blob.text().then(t=>window.__exports.push(t));if(blob.type==="application/zip")blob.arrayBuffer().then(a=>{const u=new Uint8Array(a);let s="";for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));window.__packages.push(btoa(s));});return original(blob);};return true;})()');
  await captures();
  const exported=async()=>{const n=await b.evaluate('window.__exports.length');await b.click('#export');await b.until('window.__exports.length>'+n);return JSON.parse(await b.evaluate('window.__exports.at(-1)'));};
  const closeError=()=>b.evaluate('document.querySelector("dialog .dialog-actions button")?.click()');
  const ready=()=>b.until('!document.querySelector("dialog").open&&document.querySelector(".app").getAttribute("aria-busy")==="false"');
  const uploadFolder=async files=>{
   const payload=files.map(f=>({path:f.path,data:f.data.toString('base64')}));
   await b.evaluate('(()=>{const d=new DataTransfer(),input=document.querySelector("#package-folder-file");for(const f of '+JSON.stringify(payload)+'){const file=new File([Uint8Array.from(atob(f.data),c=>c.charCodeAt(0))],f.path.split("/").at(-1));Object.defineProperty(file,"webkitRelativePath",{value:f.path});d.items.add(file);}input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
   if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');
  };
  const uploadZip=async bytes=>{
   await b.evaluate('(()=>{const d=new DataTransfer(),input=document.querySelector("#package-file");d.items.add(new File([Uint8Array.from(atob('+JSON.stringify(bytes.toString('base64'))+'),c=>c.charCodeAt(0))],"fixture.zip"));input.files=d.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
   if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');
  };
  const open=async(data,name)=>{
   await b.upload('#chart-file',JSON.stringify(data),name);
   if(await b.evaluate('!!document.querySelector("#confirm-discard")'))await b.click('#confirm-discard');
   await ready();
  };
  await t.test('always-visible warning panel jumps to exact Tick, selects note and centers it',async()=>{
   const warning=chart([{id:1,tick:1000,lane:0,type:'tap'}],{scrolls:[{tick:960,speed:0},{tick:1920,speed:1}],extensions:{opaque:{keep:true}}});
   await open(warning,'warning.json');
   await b.until('!!document.querySelector("[data-issue-type=stop-congregation]")');
   await b.click('[data-issue-type="stop-congregation"]');await b.wait(100);
   assert.equal(await b.evaluate('document.querySelector("#cursor-tick").textContent'),'1000');
   assert.equal(await b.evaluate('document.querySelector("#note-tick").value'),'1000');
   const middle=await b.evaluate('(()=>{const c=document.querySelector("canvas"),h=c.getBoundingClientRect().height-32,s=Number(c.dataset.scale),bottom=Number(c.dataset.bottomTick);return (1000-bottom)*s/h;})()');
   assert.ok(Math.abs(middle-.5)<.01,middle);
   await b.click('#timing-tab');assert.equal(await b.evaluate('document.querySelector("#selection-count").textContent'),'1');
   assert.ok(await b.evaluate('document.querySelector("#validation-panel").getBoundingClientRect().height>100'));
   await b.click('#properties-tab');
   await b.set('#chart-level',15.5);assert.equal((await exported()).level,15.5);
   await b.set('#chart-level','');assert.equal(Object.hasOwn(await exported(),'level'),false);
   await b.click('#undo');assert.equal((await exported()).level,15.5);
   await b.set('#chart-level',0);assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'15.5');
   const retained=await exported();await open(retained,'level-reopen.json');assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'15.5');
   assert.deepEqual((await exported()).extensions,warning.extensions);
  });
  await t.test('invalid import remains blocked, reports exact Tick, and does not replace the valid document',async()=>{
   const bad=chart([{id:99,tick:1440,lane:0,type:'hold',endTick:960}]);
   await b.upload('#chart-file',JSON.stringify(bad),'invalid.json');await b.until('document.querySelector("dialog").open');await closeError();
   assert.ok(await b.evaluate('!!document.querySelector("[data-issue-type=hold-end][data-severity=error]")'));
   await b.click('[data-issue-type="hold-end"]');await b.wait(80);
   assert.equal(await b.evaluate('document.querySelector("#cursor-tick").textContent'),'1440');
   assert.match(await b.evaluate('document.querySelector(".filename").textContent'),/level-reopen/);
   await b.click('#clear-read-errors');assert.equal((await exported()).notes[0].id,1);
  });
  await t.test('Swap pair numerical properties are atomic and undoable',async()=>{
   await open(mid,'swap-properties.json');await selectCanvasNote(b,2,mid);
   assert.equal(await b.evaluate('document.querySelector("#selection-count").textContent'),'2');
   await b.set('#swap-lane-a',1);await b.set('#swap-lane-b',4);await b.set('#swap-tick',2400);
   let out=await exported();assert.deepEqual(out.notes.filter(n=>n.type==='swap').map(n=>[n.tick,n.lane]),[[2400,1],[2400,4]]);
   await b.set('#swap-lane-b',1);assert.equal(await b.evaluate('document.querySelector("#swap-lane-b").value'),'4');
   await b.click('#undo');out=await exported();assert.deepEqual(out.notes.filter(n=>n.type==='swap').map(n=>n.tick),[1920,1920]);
  });
  await t.test('folder open shares audio, retains per-difficulty edits and Tick, and edits manifest metadata',async()=>{
   await b.evaluate('(()=>{window.__decodes=0;const original=AudioContext.prototype.decodeAudioData;AudioContext.prototype.decodeAudioData=function(...a){window.__decodes++;return original.apply(this,a);};return true;})()');
   await uploadFolder(fixtureFiles());await ready();
   assert.equal(await b.evaluate('document.querySelector("[data-difficulty=high]").disabled'),true);
   assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'');
   await b.set('#chart-level',11.5);await selectCanvasNote(b,1,{...low,level:11.5});
   const tick=await b.evaluate('Number(document.querySelector("#cursor-tick").textContent)'),decodes=await b.evaluate('window.__decodes');
   await b.click('[data-difficulty="mid"]');await b.wait(90);
   assert.equal(Number(await b.evaluate('document.querySelector("#cursor-tick").textContent')),tick);
   assert.equal(await b.evaluate('document.querySelector("[data-difficulty=mid]").getAttribute("aria-selected")'),'true');
   await b.set('#chart-level',18.5);await b.click('[data-difficulty="low"]');await b.wait(70);
   assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'11.5');
   assert.equal(await b.evaluate('window.__decodes'),decodes);
   await b.set('#song-title','Updated title');await b.set('#song-artist','Updated artist');
   await b.set('#song-title','');assert.ok(await b.evaluate('!!document.querySelector("[data-issue-type=manifest-title]")'));
   await b.set('#song-title','Updated title');assert.equal(await b.evaluate('document.querySelectorAll("[data-severity=error]").length'),0);
   assert.equal(await b.evaluate('document.querySelector(".package-caption").textContent'),'Updated title');
   await b.click('[data-issue-type="off-grid"]');await b.wait(80);
   assert.equal(await b.evaluate('document.querySelector("[data-difficulty=mid]").getAttribute("aria-selected")'),'true');
   assert.equal(await b.evaluate('document.querySelector("#note-tick").value'),'1001');
  });
  await t.test('package autosave restores all difficulty drafts, shared metadata and audio after reload',async()=>{
   await b.until('document.querySelector("#autosave-status").textContent==="自動保存済み"');
   await b.navigate();await b.until('!!document.querySelector("#restore")&&document.querySelector("dialog").open');
   await b.click('#restore');await ready();await captures();
   assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'18.5');
   assert.equal(await b.evaluate('document.querySelector("#song-title").value'),'Updated title');
   assert.equal(await b.evaluate('document.querySelector(".audio-name").textContent'),'music.wav');
   await b.click('[data-difficulty="low"]');await b.wait(70);assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'11.5');
  });
  let archive;
  await t.test('actual package ZIP download and reopen preserve both charts, manifest, audio and extra files',async()=>{
   await b.click('#export-package');await b.until('window.__packages.length>0');archive=Buffer.from(await b.evaluate('window.__packages.at(-1)'),'base64');fs.writeFileSync('.artifacts/m3/fixture-roundtrip.zip',archive);
   const zip=await Zip.loadAsync(archive),m=JSON.parse(await zip.file('songs/fixture/manifest.json').async('string'));
   assert.equal(m.title,'Updated title');assert.equal(m.artist,'Updated artist');assert.deepEqual(m.charts,manifest.charts);
   assert.equal(JSON.parse(await zip.file('songs/fixture/low.json').async('string')).level,11.5);
   assert.equal(JSON.parse(await zip.file('songs/fixture/mid.json').async('string')).level,18.5);
   assert.deepEqual(JSON.parse(await zip.file('songs/fixture/low.json').async('string')).extensions,low.extensions);
   assert.deepEqual(await zip.file('songs/fixture/music.wav').async('nodebuffer'),audio);
   assert.equal(await zip.file('songs/fixture/readme.txt').async('string'),'Preserve extra package files.');
   for(let i=0;i<40&&!fs.existsSync(path.join(downloads,'fixture.zip'));i++)await b.wait(50);
   assert.ok(fs.existsSync(path.join(downloads,'fixture.zip')),'No actual ZIP download');
   await uploadZip(archive);await ready();
   assert.equal(await b.evaluate('document.querySelector("#song-title").value'),'Updated title');
   await b.click('[data-difficulty="mid"]');await b.wait(70);assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'18.5');
   const shot=await b.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.artifacts/m3/package-inspector.png',Buffer.from(shot.data,'base64'));
  });
  await t.test('duplicate manifest IDs and unsafe ZIP names surface in validation without data loss',async()=>{
   const duplicate=structuredClone(manifest);duplicate.charts[1].id=duplicate.charts[0].id;
   await uploadFolder(fixtureFiles(duplicate));await b.until('document.querySelector("dialog").open');await closeError();
   assert.ok(await b.evaluate('!!document.querySelector("[data-issue-type=manifest-duplicate-id]")'));await b.click('#clear-read-errors');
   const unsafe=new Zip().file('../bad.txt','bad').file('fixture/manifest.json',JSON.stringify(manifest));
   await uploadZip(await unsafe.generateAsync({type:'nodebuffer'}));await b.until('document.querySelector("dialog").open');await closeError();
   assert.match(await b.evaluate('document.querySelector("#validation-panel").textContent'),/安全でない/);await b.click('#clear-read-errors');
   assert.equal(await b.evaluate('document.querySelector("#song-title").value'),'Updated title');
  });
  await t.test('manifest file/drop requests sibling folder permission rather than pretending to read it',async()=>{
   await b.upload('#package-file',JSON.stringify(manifest),'manifest.json');await b.until('!!document.querySelector("#choose-package-folder")&&document.querySelector("dialog").open');
   assert.match(await b.evaluate('document.querySelector("dialog").textContent'),/隣のファイル/);
   await b.evaluate('document.querySelector("dialog .dialog-actions button").click()');
   await b.evaluate('(()=>{const d=new DataTransfer();d.items.add(new File(['+JSON.stringify(JSON.stringify(manifest))+'],"manifest.json"));window.dispatchEvent(new DragEvent("drop",{dataTransfer:d,bubbles:true,cancelable:true}));return true;})()');
   await b.until('!!document.querySelector("#choose-package-folder")&&document.querySelector("dialog").open');
   await uploadFolder(fixtureFiles());await ready();assert.equal(await b.evaluate('document.querySelector("#song-title").value'),manifest.title);
  });
  await t.test('an actual migrated Unity Circuit package opens, edits, exports and reopens without touching Unity',async()=>{
   const root=path.join(process.env.UNITY_PROJECT_PATH||'C:/Users/sider/Unity/Projects/Re_Inverse','Assets/StreamingAssets/ReInverse/songs/circuit');
   assert.ok(fs.existsSync(root),'The actual Phase 4 package must be tested in this environment');
   const m=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')),files=['manifest.json',m.audio,...m.charts.map(c=>c.path)].map(p=>({path:m.id+'/'+p,data:fs.readFileSync(path.join(root,p))}));
   await uploadFolder(files);await ready();await b.set('#chart-level',12.5);
   const count=await b.evaluate('window.__packages.length');await b.click('#export-package');await b.until('window.__packages.length>'+count);
   const bytes=Buffer.from(await b.evaluate('window.__packages.at(-1)'),'base64'),z=await Zip.loadAsync(bytes);
   assert.deepEqual(JSON.parse(await z.file('songs/circuit/manifest.json').async('string')),m);
   assert.deepEqual(await z.file('songs/circuit/'+m.audio).async('nodebuffer'),files.find(f=>f.path.endsWith(m.audio)).data);
   const compiled=JSON.parse(await z.file('songs/circuit/'+m.charts[0].path).async('string'));assert.equal(compiled.level,12.5);parseChart(JSON.stringify(compiled));
   await uploadZip(bytes);await ready();assert.equal(await b.evaluate('document.querySelector("#chart-level").value'),'12.5');
  });
  await t.test('persisted signed millisecond calibration affects click scheduling only',async()=>{
   await b.click('#stop');const paused=await b.evaluate('document.querySelector("#time").textContent');
   await b.set('#playback-offset',100);assert.equal(await b.evaluate('document.querySelector("#time").textContent'),paused);
   await b.evaluate('(()=>{window.__clicks=[];window.__anchors=[];const buffer=AudioContext.prototype.createBufferSource,osc=AudioContext.prototype.createOscillator;AudioContext.prototype.createBufferSource=function(){const node=buffer.call(this),start=node.start.bind(node);node.start=(when,offset)=>{window.__anchors.push({when,offset,rate:node.playbackRate.value});start(when,offset);};return node;};AudioContext.prototype.createOscillator=function(){const node=osc.call(this),start=node.start.bind(node);node.start=when=>{window.__clicks.push({when,frequency:node.frequency.value,anchor:window.__anchors.at(-1)});start(when);};return node;};for(const input of document.querySelectorAll(".transport .check input"))if(!input.checked)input.click();return true;})()');
   await b.set('#playback-rate',.5);await b.click('#play');await b.wait(1250);await b.click('#play');
   const output=await exported(),timeline=new ChartTimeline(output.bpms,output.scrolls),times=new Set(output.notes.map(n=>timeline.audioTimeForTick(n.tick,output.audioOffsetMs??0)));
   for(let tick=0;tick<timeline.toTick(output.durationSeconds);tick+=960)times.add(timeline.audioTimeForTick(tick,output.audioOffsetMs??0));
   const clicks=await b.evaluate('window.__clicks');assert.ok(clicks.length>0);
   for(const c of clicks)assert.ok([...times].some(time=>Math.abs(c.when-(c.anchor.when+(time-c.anchor.offset)/c.anchor.rate+.1))<1e-7));
   await b.click('#stop');await b.set('#playback-offset',-80);
   await b.evaluate('window.__clicks=[]');await b.click('#play');await b.wait(1250);await b.click('#play');
   const early=await b.evaluate('window.__clicks');assert.ok(early.length>0);
   for(const c of early)assert.ok([...times].some(time=>Math.abs(c.when-(c.anchor.when+(time-c.anchor.offset)/c.anchor.rate-.08))<1e-7));
   assert.equal(await b.evaluate('localStorage.getItem("NoteEditor.clickCalibrationMs")'),'-80');
   await b.set('#playback-offset',1001);assert.equal(await b.evaluate('document.querySelector("#playback-offset").value'),'-80');
   await b.navigate();await b.until('!document.querySelector("#open-chart").disabled');assert.equal(await b.evaluate('document.querySelector("#playback-offset").value'),'-80');
   assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});
