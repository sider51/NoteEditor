const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),Zip=require('jszip');
const {EditorDocument}=require('../.test-dist/editor/document');
const {gridOffsetTicks,setGridOffsetTicks,snapEditorTick,compileChart,convertRicf,importMcz,parseChart,serializeChart}=require('../.test-dist/core');
const {gameVisuals,burstAt,displayRails}=require('../.test-dist/editor/game-visuals');
const fixture=()=>JSON.parse(fs.readFileSync('public/examples/m1-ramp.json','utf8'));
test('R1 grid offset stays inside extensions and never changes compiled notes/timing',()=>{
 const c=fixture(),before=compileChart(c);setGridOffsetTicks(c,-123);a.equal(gridOffsetTicks(c),-123);a.equal(Object.hasOwn(c,'gridOffsetTicks'),false);a.deepEqual(compileChart(c),before);a.equal(gridOffsetTicks(parseChart(serializeChart(c))),-123);a.deepEqual(c.extensions.custom,fixture().extensions.custom);a.equal(snapEditorTick(250,240,123),363);a.throws(()=>setGridOffsetTicks(c,1.2));
 const opaque=fixture();opaque.extensions.noteEditor='keep';a.throws(()=>setGridOffsetTicks(opaque,960));a.equal(opaque.extensions.noteEditor,'keep');
});
test('R1 old grid_offset beats convert to ticks including MCZ metadata',async()=>{
 const old={version:2,metadata:{resolution:960,laneCount:7,grid_offset:-2,audio:{offset:0}},timing:{bpms:[{tick:0,bpm:120}],scrolls:[],stops:[],timeSignatures:[]},notes:[{id:1,tick:960,lane:0,type:'tap'}],events:[]};
 const c=convertRicf(old,{durationSeconds:4});a.equal(gridOffsetTicks(c),-1920);a.equal(c.extensions.legacyImport.metadata.grid_offset,-2);a.equal(old.metadata.grid_offset,-2);
 const mc={meta:{song:{title:'MC'},grid_offset:2},time:[{beat:[0,0,1],bpm:120}],note:[{beat:[1,0,1],column:0}]},zip=new Zip().file('1/1.mc',JSON.stringify(mc));
 a.equal(gridOffsetTicks((await importMcz(await zip.generateAsync({type:'uint8array'}),{durationSeconds:4})).chart),1920);
});
test('R1 floating paste starts without a mutation and cancel leaves chart/history untouched',()=>{
 const d=new EditorDocument(fixture());d.select([1,2]);d.copy();const before=d.export();a.equal(d.beginPaste(),true);a.equal(d.export(),before);a.equal(d.historyPosition,0);a.deepEqual(d.pasteGhosts.map(n=>n.slot),[0,1]);d.cancelPaste();a.equal(d.floating,null);a.equal(d.historyPosition,0);a.equal(d.export(),before);
});
test('R1 floating anchor, mirror and scale preserve Hold ends and whole Swap pairs',()=>{
 const d=new EditorDocument(fixture());d.select(d.chart.notes.map(n=>n.id));d.copy();d.beginPaste(.5);d.floating.tick=7000;d.floating.slot=5;d.flipPaste();
 a.deepEqual(d.pasteGhosts.map(n=>n.tick),[7000,7240,7480,7480,7720,8680,9520]);a.deepEqual(d.pasteGhosts.map(n=>n.slot),[5,4,5,0,3,1,2]);
 a.equal(d.commitPaste(),true);a.equal(d.floating,null);const pair=d.selectedNotes.filter(n=>n.type==='swap');a.equal(pair[0].pair,pair[1].pair);a.notEqual(pair[0].pair,'A');a.equal(d.selectedNotes.find(n=>n.type==='hold').endTick,8200);a.equal(d.historyPosition,1);d.undo();a.deepEqual(d.chart,fixture());
});
test('R1 failed placement is atomic and stays floating until corrected',()=>{
 const d=new EditorDocument(fixture());d.select([1]);d.copy();d.beginPaste();d.floating.tick=960;d.floating.slot=0;const before=d.export();a.equal(d.commitPaste(),false);a.ok(d.floating);a.equal(d.export(),before);a.equal(d.historyPosition,0);a.match(d.status,/同一レーン/);
 d.floating.tick=1200;d.floating.slot=1;a.equal(d.commitPaste(),true);a.equal(d.historyPosition,1);
});
test('R1 out-of-board and rounded zero Hold failures keep the floating proposal',()=>{
 const d=new EditorDocument(fixture());d.select([3]);d.copy();d.beginPaste();d.floating.slot=1;d.floating.tick=7000;a.equal(d.commitPaste(),false);a.ok(d.floating);d.floating.slot=0;a.equal(d.commitPaste(),true);
 const h=new EditorDocument();h.add('hold',0,0,1);h.copy();a.equal(h.beginPaste(1e308),false);a.equal(h.floating,null);h.beginPaste(.1);h.floating.tick=960;a.equal(h.commitPaste(),false);a.match(h.status,/Hold/);a.ok(h.floating);a.equal(h.chart.notes.length,1);
});
test('R1 game visual parameters and passage envelopes match the Unity sources',()=>{
 a.equal(gameVisuals.noteWidth,.75);a.equal(gameVisuals.tailWidth,.535);a.equal(gameVisuals.bodyWidth,.42);a.equal(gameVisuals.glow.swap[3],.37);
 a.equal(burstAt(0).diameter,.20);a.ok(Math.abs(burstAt(.30).diameter-1.05)<1e-12);a.equal(burstAt(.32).fade,0);a.equal(burstAt(.36).active,false);
 const c=compileChart(fixture()),time=c.timeline.toSeconds(1920),before=displayRails(c.exchanges?require('../.test-dist/core').swapTimeline(fixture().notes):null,t=>c.timeline.toSeconds(t),time);
 a.equal(before[0].slot,0);const middle=displayRails(require('../.test-dist/core').swapTimeline(fixture().notes),t=>c.timeline.toSeconds(t),time+.15);a.ok(middle[0].slot>0&&middle[0].slot<5);a.equal(displayRails(require('../.test-dist/core').swapTimeline(fixture().notes),t=>c.timeline.toSeconds(t),time+.30)[0].slot,5);
});
test('R1 four note PNGs are the unchanged Unity reference assets',()=>{
 const reference=JSON.parse(fs.readFileSync('docs/game-visual-reference.json','utf8'));for(const item of reference.assets){a.equal(crypto.createHash('sha256').update(fs.readFileSync(item.editorPath)).digest('hex'),item.sha256);}
});
