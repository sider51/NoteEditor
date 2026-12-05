const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {EditorDocument}=require('../.test-dist/editor/document');
const {parseChart}=require('../.test-dist/core');
const fixture=()=>parseChart(fs.readFileSync('public/examples/m1-ramp.json','utf8'));
test('M1 blank draft is editable but not exportable',()=>{const d=new EditorDocument();a.throws(()=>d.export());a.equal(d.add('tap',0,0),true);a.doesNotThrow(()=>d.export());a.equal(d.dirty,true);d.markExported();a.equal(d.dirty,false);});
test('M1 invalid edit is atomic and keeps Undo stack',()=>{const d=new EditorDocument(fixture()),before=d.export();a.equal(d.add('tap',960,0),false);a.equal(d.export(),before);a.equal(d.canUndo,false);a.equal(d.add('tap',480,2),true);const after=d.export();a.equal(d.undo(),true);a.equal(d.export(),before);a.equal(d.redo(),true);a.equal(d.export(),after);});
test('M1 Swap two-stage commit is atomic, delete/copy include the pair',()=>{const d=new EditorDocument();a.equal(d.add('swap',960,0,undefined,5),true);d.select([1]);a.equal(d.copy(),2);a.equal(d.paste(1920),true);a.equal(d.chart.notes.length,4);a.notEqual(d.chart.notes[0].pair,d.chart.notes[2].pair);d.select([1]);a.equal(d.deleteSelection(),true);a.equal(d.chart.notes.length,2);d.undo();a.equal(d.chart.notes.length,4);});
test('M1 Hold move keeps duration; property edits validate boundaries',()=>{const d=new EditorDocument(fixture());d.select([5]);const duration=d.selectedNotes[0].endTick-d.selectedNotes[0].tick;a.equal(d.moveSelection(240,1),true);a.equal(d.selectedNotes[0].endTick-d.selectedNotes[0].tick,duration);a.equal(d.editSelected(4000,3,2000),false);d.undo();a.equal(d.chart.notes.find(n=>n.id===5).lane,2);});
test('M1 physical movement uses before-tick layout',()=>{const d=new EditorDocument(fixture());d.select([6]);const originalSlot=d.slot(d.selectedNotes[0]);a.equal(d.moveSelection(0,-1),true);a.equal(d.slot(d.selectedNotes[0]),originalSlot-1);});
test('M1 timing commands retain ramp and opaque extensions across Undo/save',()=>{const d=new EditorDocument(fixture()),before=d.export();a.equal(d.execute('BPM',c=>c.bpms.push({tick:7000,bpm:100})),true);a.equal(d.undo(),true);a.equal(d.export(),before);const out=parseChart(d.export());a.equal(out.scrolls[1].endTick,5760);a.equal(out.scrolls[1].easing,'outQuad');a.deepEqual(out.extensions,fixture().extensions);});

test('M1 mirror reflects physical slots after earlier exchanges',()=>{
 const d=new EditorDocument({format:'re-inverse-2d',version:2,resolution:960,laneCount:6,durationSeconds:4,bpms:[{tick:0,bpm:120}],notes:[{id:1,tick:480,lane:0,type:'swap',pair:'A'},{id:2,tick:480,lane:1,type:'swap',pair:'A'},{id:3,tick:960,lane:0,type:'tap'}]});
 d.select([3]);a.equal(d.slot(d.selectedNotes[0]),1);a.equal(d.mirror(),true);a.equal(d.slot(d.selectedNotes[0]),4);d.undo();a.equal(d.slot(d.selectedNotes[0]),1);
});

test('M1 paste retains physical placement across exchanges',()=>{
 const d=new EditorDocument(fixture());d.select([1]);d.copy();a.equal(d.paste(2400),true);const pasted=d.selectedNotes[0];a.equal(d.slot(pasted),0);a.equal(pasted.lane,5);d.undo();a.equal(d.chart.notes.length,7);
});
test('M1 long sessions retain the latest 128 undoable commands',()=>{
 const d=new EditorDocument();d.add('tap',0,0);
 for(let tick=1;tick<=130;tick++)a.equal(d.execute('nudge',c=>c.notes[0].tick=tick),true);
 let count=0;while(d.undo())count++;a.equal(count,128);a.equal(d.chart.notes[0].tick,2);
 while(d.redo()){}a.equal(d.chart.notes[0].tick,130);
});
