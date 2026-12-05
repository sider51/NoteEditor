const test=require('node:test'),a=require('node:assert/strict');
const {parseManifest,validateManifest,readSongPackage,validateSongDocuments,ChartError,safePackagePath,isRuntimeId,clickPlaybackTime,clickWindow,ChartTimeline}=require('../.test-dist/core');
const {EditorDocument}=require('../.test-dist/editor/document');
const {SongProject}=require('../.test-dist/editor/project');
const {chart,tap,swap,hold}=require('./helpers.cjs');
const manifest=()=>({id:'fixture',title:'Test title',artist:'Artist',audio:'audio/music.wav',charts:[{id:'fixture-low',difficulty:'Low',path:'low.json'},{id:'fixture-mid',difficulty:'Mid',path:'mid.json'}]});
const sources=()=>new Map([['audio/music.wav',undefined],['low.json',JSON.stringify(chart([tap(1,960,0)],{level:10.5,extensions:{unknown:{values:[null,3,'keep']}}}))],['mid.json',JSON.stringify(chart(swap(1,1920,0,5)))]]);

test('M3 Phase 4 manifest contract and two chart documents roundtrip',()=>{
 const m=manifest(),opened=readSongPackage(JSON.stringify(m),sources());a.deepEqual(opened.manifest,m);a.equal(opened.charts[0].level,10.5);
 a.deepEqual(opened.charts[0].extensions,{unknown:{values:[null,3,'keep']}});a.equal(opened.charts[1].notes.length,2);
 a.deepEqual(validateSongDocuments(m,opened.charts,new Set(sources().keys())),[]);
 for(const difficulty of ['Low','mid','HIGH','sP']){const x=manifest();x.charts=[{...x.charts[0],difficulty}];a.equal(validateManifest(x).length,0);}
});
test('M3 runtime ID and SafePath rules do not silently rewrite names',()=>{
 a.equal(isRuntimeId('曲_1-A'),true);a.equal(isRuntimeId('a'.repeat(80)),true);
 for(const id of ['', 'a'.repeat(81),'bad.id','two words','𝒜'])a.equal(isRuntimeId(id),false,id);
 for(const p of ['../a','/a','a\\b','x:a','x%20a','x?a','x#a','./a','a//b'])a.equal(safePackagePath(p),false,p);
 a.equal(safePackagePath('charts/mid.json'),true);a.equal(safePackagePath('\uFEFF'),true);a.equal(safePackagePath('\u0085'),false);
 const exotic=manifest();exotic.title='\uFEFF';a.equal(validateManifest(exotic).length,0);
});
test('M3 manifest reports duplicate IDs, duplicate difficulties, unsupported values and missing files',()=>{
 const cases=[
 [m=>m.charts[1].id=m.charts[0].id,'manifest-duplicate-id'],
 [m=>m.charts[1].difficulty='LOW','manifest-duplicate-difficulty'],
 [m=>m.charts[1].difficulty='Normal','manifest-difficulty'],
 [m=>m.audio='../music.wav','manifest-path'],
 [m=>m.charts[1].path='missing.json','package-missing'],
 [m=>m.title='','manifest-title'],
 [m=>m.audio='missing.wav','package-missing']];
 for(const [change,type]of cases){const m=manifest();change(m);a.ok(validateManifest(m,new Set(sources().keys())).some(i=>i.type===type));a.throws(()=>readSongPackage(JSON.stringify(m),sources()),ChartError);}
});
test('M3 malformed, duplicate-key, unknown and mistyped manifest fields are rejected',()=>{
 for(const text of ['{',JSON.stringify({...manifest(),extra:true}),JSON.stringify({...manifest(),audio:42}),JSON.stringify(manifest()).replace('"title":','"id":"another","title":')])a.throws(()=>parseManifest(text),ChartError);
});
test('M3 package chart errors retain exact file, Tick and target note',()=>{
 const files=sources();files.set('mid.json',JSON.stringify(chart([hold(7,1920,1,960)])));
 a.throws(()=>readSongPackage(JSON.stringify(manifest()),files),e=>e instanceof ChartError&&e.issues.some(i=>i.path==='mid.json'&&i.chartIndex===1&&i.tick===1920&&i.noteId===7));
});
test('M3 stop congregation warnings remain nonblocking and retain chart location',()=>{
 const m=manifest(),charts=[chart([tap(1,1000,0)],{scrolls:[{tick:960,speed:0},{tick:1920,speed:1}]}),chart(swap(1,1920,0,5))];
 const issues=validateSongDocuments(m,charts,new Set(sources().keys()),{snapTicks:240});
 a.equal(issues.filter(i=>i.severity==='error').length,0);a.ok(issues.some(i=>i.type==='stop-congregation'&&i.chartIndex===0&&i.noteId===1&&i.tick===1000));a.ok(issues.some(i=>i.type==='off-grid'));
});
test('M3 level addition, deletion and Undo preserve opaque provenance',()=>{
 const d=new EditorDocument(chart([tap(1,960,0)],{extensions:{legacyAdaptation:{originalLevel:11},opaque:{x:[1,null]}}}));
 const before=d.export();a.equal(d.execute('level',c=>c.level=15.5),true);a.equal(JSON.parse(d.export()).level,15.5);
 a.equal(d.execute('clear',c=>delete c.level),true);a.equal(Object.hasOwn(JSON.parse(d.export()),'level'),false);
 d.undo();a.equal(d.chart.level,15.5);d.undo();a.equal(d.export(),before);
 for(const value of [0,-1,Infinity,NaN]){a.equal(d.execute('invalid',c=>c.level=value),false);a.equal(d.export(),before);}
});
test('M3 Swap properties edit both partners atomically and Undo invalid lane conflicts',()=>{
 const d=new EditorDocument(chart(swap(1,1920,0,5)));d.selectPair(1);
 a.equal(d.editSwapPair(2400,1,4),true);a.deepEqual(d.chart.notes.map(n=>[n.tick,n.lane]),[[2400,1],[2400,4]]);
 const before=d.export();a.equal(d.editSwapPair(2400,1,1),false);a.equal(d.export(),before);d.undo();a.equal(d.chart.notes[0].tick,1920);d.redo();a.equal(d.chart.notes[1].lane,4);
});
test('M3 per-difficulty edits, Undo, metadata and restoration are independent',()=>{
 const opened=readSongPackage(JSON.stringify(manifest()),sources()),p=new SongProject(opened.manifest,opened.charts);
 a.equal(p.document.execute('level',c=>c.level=12.5),true);p.active=1;a.equal(p.document.execute('level',c=>c.level=17),true);p.document.undo();
 p.manifest.title='Updated';p.manifest.artist='New artist';const saved=p.snapshot(),restored=SongProject.restore(saved);
 a.equal(restored.active,1);a.equal(restored.documents[0].chart.level,12.5);a.equal(restored.documents[1].chart.level,undefined);a.equal(restored.manifest.title,'Updated');a.equal(restored.dirty,true);
 restored.manifest.title='';const draft=SongProject.restore(restored.snapshot());a.equal(draft.manifest.title,'');a.ok(validateManifest(draft.manifest).some(i=>i.type==='manifest-title'));
 restored.markExported();a.equal(restored.dirty,false);
});
test('M3 legal shared chart paths stay shared; conflicting recovery never silently discards data',()=>{
 const m=manifest();m.charts[1].path='low.json';const opened=readSongPackage(JSON.stringify(m),sources()),p=new SongProject(opened.manifest,opened.charts);
 a.equal(p.documents[0],p.documents[1]);p.document.execute('level',c=>c.level=9);a.equal(p.documents[1].chart.level,9);
 const snapshot=p.snapshot();snapshot.documents[1].chart.level=20;a.throws(()=>SongProject.restore(snapshot));
});
test('M3 calibration shifts only real click output time at all playback rates',()=>{
 const t=new ChartTimeline([{tick:0,bpm:120}],[{tick:0,speed:-1}]),event=t.audioTimeForTick(960,-25);
 for(const rate of [.25,.5,.75,1])for(const ms of [-100,0,100]){
  a.ok(Math.abs(clickPlaybackTime(event,10,0,rate,ms)-(10+event/rate+ms/1000))<1e-12);
  a.equal(t.toSeconds(960),.5);a.equal(t.visualTimeAtTick(960),-.5);
 }
 a.throws(()=>clickPlaybackTime(1,0,0,1,1001));a.throws(()=>clickPlaybackTime(1,0,0,1,NaN));
});
test('M3 scheduler includes delayed tail clicks and early lookahead without duplicate events',()=>{
 const delayed=clickWindow(1,4,.5,200,-Infinity);a.ok(delayed.lower<=.9&&delayed.end>1);
 const early=clickWindow(1,4,.5,-200,-Infinity);a.ok(early.lower>=1.1&&early.end>1.1);
 const next=clickWindow(1.01,4,.5,200,delayed.end);a.equal(next.lower,delayed.end);
});
