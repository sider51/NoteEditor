const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {EditorDocument}=require('../.test-dist/editor/document'),{SongProject}=require('../.test-dist/editor/project');
const {roundTick,validateChart}=require('../.test-dist/core');
const {defaultBindings,chord,reserved,validChord,assign,conflicts,readBindings,writeBindings,commandForKey,searchCommands,commandSpecs}=require('../.test-dist/editor/commands');
const fixture=()=>JSON.parse(fs.readFileSync('public/examples/m1-ramp.json','utf8'));
test('M4 shortcut defaults are unique, persisted and conflict transfer is explicit',()=>{
 const d=defaultBindings();a.equal(commandForKey(d,'Mod+k'),'palette');a.equal(chord({key:'K',ctrlKey:true}),'Mod+k');a.equal(chord({key:'Z',metaKey:true,shiftKey:true}),'Mod+Shift+z');
 a.deepEqual(conflicts(d,'pen','v'),['select']);a.throws(()=>assign(d,'pen','v'));const next=assign(d,'pen','v',true);a.deepEqual(next.select,[]);a.deepEqual(next.pen,['v']);a.deepEqual(readBindings(writeBindings(next)),next);a.deepEqual(d.select,['v']);
 const seen=new Set();for(const c of commandSpecs)for(const key of d[c.id]){a.equal(validChord(key),true,key);a.equal(seen.has(key),false,key);seen.add(key);}
});
test('M4 browser reserved operations cannot be captured or loaded',()=>{
 for(const key of ['Mod+r','Mod+Shift+r','F3','F4','F7','F10','F5','F11','Mod+l','Mod+t','Mod+w','Alt+ArrowLeft','Mod+Shift+i']){a.equal(reserved(key),true,key);a.equal(commandForKey({play:[key]},key),undefined);a.throws(()=>assign(defaultBindings(),'play',key));}
 a.equal(chord({key:'Process',isComposing:true}),null);
 for(const raw of ['bad',JSON.stringify({version:2,bindings:{}}),JSON.stringify({version:1,bindings:{play:['Mod+r']}}),JSON.stringify({version:1,bindings:{play:['v']}})])a.deepEqual(readBindings(raw),defaultBindings());
});
test('M4 command search keeps disabled entries and matches partial names/groups',()=>{
 const commands=[{id:'a',label:'JSONを書き出す',group:'ファイル',enabled:true},{id:'b',label:'選択ツール',group:'ツール',enabled:false}];a.deepEqual(searchCommands(commands,'書き出'),[commands[0]]);a.deepEqual(searchCommands(commands,'ツール'),[commands[1]]);a.deepEqual(searchCommands(commands,'none'),[]);
});
test('M4 history jumps preserve selection, clean status and redo branch semantics',()=>{
 const d=new EditorDocument(fixture()),original=d.export();d.select([1]);d.moveSelection(240);d.moveSelection(240);d.select([5]);d.moveSelection(240);const final=d.export();a.equal(d.history.length,4);a.match(d.history[1].summary,/960 → Tick 1200/);
 a.equal(d.goToHistory(0),true);a.equal(d.export(),original);a.deepEqual([...d.selection],[1]);a.equal(d.dirty,false);
 a.equal(d.goToHistory(3),true);a.equal(d.export(),final);a.deepEqual([...d.selection],[5]);
 d.goToHistory(1);d.add('tap',4000,3);a.equal(d.canRedo,false);a.equal(d.historyPosition,2);a.equal(d.goToHistory(9),false);
});
test('M4 history is separate per chart tab, including redo state',()=>{
 const m={id:'x',title:'x',artist:'x',audio:'music.wav',charts:[{id:'a',difficulty:'Low',path:'low.json'},{id:'b',difficulty:'Mid',path:'mid.json'}]},p=new SongProject(m,[fixture(),fixture()]);
 p.documents[0].select([1]);p.documents[0].moveSelection(240);p.active=1;a.equal(p.document.historyPosition,0);p.document.select([5]);p.document.moveSelection(240);p.document.moveSelection(240);p.document.undo();a.equal(p.document.canRedo,true);p.active=0;a.equal(p.document.historyPosition,1);a.equal(p.document.canRedo,false);p.active=1;a.equal(p.document.canRedo,true);
});
test('M4 half-time paste scales ticks, Hold ends, new Swap pair and physical slots',()=>{
 const d=new EditorDocument(fixture());d.select(d.chart.notes.map(n=>n.id));d.copy();a.equal(d.pasteScaled(.5,7000),true);
 const n=d.selectedNotes;a.deepEqual(n.map(n=>n.tick),[7000,7240,7480,7480,7720,8680,9520]);a.equal(n.find(n=>n.type==='hold').endTick,8200);
 const pair=n.filter(n=>n.type==='swap');a.equal(pair[0].pair,pair[1].pair);a.notEqual(pair[0].pair,'A');a.equal(new Set(n.map(n=>n.id)).size,7);a.equal(d.historyPosition,1);
 d.undo();a.deepEqual(d.chart,fixture());d.redo();a.equal(d.selectedNotes.length,7);
});
test('M4 rate-one paste matches normal output and rounding is shared with core',()=>{
 const aDoc=new EditorDocument(fixture()),bDoc=new EditorDocument(fixture());for(const d of [aDoc,bDoc]){d.select([1,2]);d.copy();}
 aDoc.paste(7000);bDoc.pasteScaled(1,7000);a.deepEqual(aDoc.chart,bDoc.chart);a.equal(roundTick(.5),1);a.equal(roundTick(1.5),2);
 const d=new EditorDocument();d.add('hold',0,0,1);d.copy();a.equal(d.pasteScaled(.5,960),true);a.equal(d.selectedNotes[0].endTick,961);a.equal(d.pasteScaled(.1,1920),true);a.equal(d.selectedNotes[0].endTick,1920);a.ok(validateChart(d.chart).some(i=>i.type==='hold-end'));a.throws(()=>d.export());
});
test('M4 overlapping scaled drafts are kept, undoable, recoverable and never exportable',()=>{
 const d=new EditorDocument(fixture());d.select([1]);d.copy();a.equal(d.paste(960),false);a.equal(d.pasteScaled(.5,960),true);a.equal(d.chart.notes.length,8);a.ok(d.issues.some(i=>i.type==='duplicate-head'));a.equal(EditorDocument.recoverable(d.chart),true);a.throws(()=>d.export());a.equal(d.goToHistory(0),true);a.doesNotThrow(()=>d.export());d.redo();d.deleteSelection();a.doesNotThrow(()=>d.export());
 const bad=fixture();bad.bpms[0].bpm=0;a.equal(EditorDocument.recoverable(bad),false);for(const factor of [0,-1,NaN,Infinity])a.equal(d.pasteScaled(factor),false);
});

test('M4 multiple invalid draft notes can be repaired incrementally and package drafts restore',()=>{
 const d=new EditorDocument(fixture());d.select([1,2]);d.copy();d.pasteScaled(1,960);const ids=d.selectedNotes.map(n=>n.id);a.equal(d.deleteIds([ids[0]]),true);a.ok(validateChart(d.chart).some(i=>i.severity==='error'));a.equal(d.deleteIds([ids[1]]),true);a.doesNotThrow(()=>d.export());
 const m={id:'draft',title:'Draft',artist:'x',audio:'music.wav',charts:[{id:'low',difficulty:'Low',path:'low.json'}]},p=new SongProject(m,[fixture()]);p.document.select([1]);p.document.copy();p.document.pasteScaled(.5,960);const restored=SongProject.restore(p.snapshot());a.deepEqual(restored.document.chart,p.document.chart);a.throws(()=>restored.document.export());
});
