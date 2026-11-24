const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/gimmicks.js');
require('../js/chart_2d.js');

const chart = (notes, overrides={}) => ({
  format:'re-inverse-2d',version:1,resolution:960,laneCount:6,durationSeconds:5,
  bpms:[{tick:0,bpm:120}],notes,...overrides
});
const tap = (id,tick,lane) => ({id,tick,lane,type:'tap'});
const flip = (id,tick,lane,direction) => ({id,tick,lane,type:'flip',direction});
const swap = (id,tick,a,b,pair='A') => [a,b].map((lane,i)=>({id:id+i,tick,lane,type:'swap',pair}));
const hold = (id,tick,lane,endTick) => ({id,tick,lane,type:'hold',endTick});

test('2D round trips gameplay data and opaque extensions, including originalLevel',()=>{
  const data=chart([
    hold(1,0,5,480),tap(2,960,1),flip(3,960,0,'right'),
    flip(4,1440,0,'right'),...swap(5,1920,1,5),{...tap(7,2400,4),type:'trace'}
  ],{title:'Test',audioOffsetMs:-22.5,bpms:[{tick:0,bpm:120},{tick:1200,bpm:150}],
    scrolls:[{tick:1000,speed:1.4}],extensions:{legacyAdaptation:{originalLevel:17,source:'old'},custom:{list:[1,null]}}});
  const editor=Chart2D.toEditor(data);
  assert.deepEqual(Chart2D.createExport(editor),data);
  const line=PairFlipRules.timeline(editor.notes,true);
  assert.deepEqual(PairFlipRules.before(line.history,960),[0,1,2,3,4,5]);
  assert.deepEqual(PairFlipRules.before(line.history,1440),[1,0,2,3,4,5]);
  assert.deepEqual(PairFlipRules.after(line.history,1440),[1,2,0,3,4,5]);
});

test('simultaneous disjoint swaps and flips use the same pre-tick slots',()=>{
  const data=chart([...swap(1,960,0,5),...swap(3,960,1,4,'B'),flip(5,960,2,'right')]);
  const notes=Chart2D.toEditor(data).notes;
  assert.deepEqual(PairFlipRules.timeline(notes,true).history.at(-1).after,[5,4,3,2,1,0]);
  assert.throws(()=>Chart2D.toEditor(chart([...swap(1,960,0,5),flip(3,960,4,'right')])),/重なります/);
  assert.throws(()=>Chart2D.toEditor(chart([flip(1,0,0,'left')])),/移動先/);
});

test('swap IDs bind exactly two different lanes at one tick',()=>{
  for(const notes of [
    [swap(1,960,0,5)[0]],
    swap(1,960,0,0),
    swap(1,960,0,5).map((n,i)=>({...n,tick:n.tick+i})),
    [...swap(1,960,0,5),...swap(3,1920,1,4)],
    swap(1,960,0,5,'  ')
  ]) assert.throws(()=>Chart2D.toEditor(chart(notes)));
});

test('a flip target cannot intersect a Hold, including either endpoint',()=>{
  for(const tick of [480,720,960]){
    assert.throws(()=>Chart2D.toEditor(chart([hold(1,480,1,960),flip(2,tick,0,'right')])),/端点/);
  }
  assert.doesNotThrow(()=>Chart2D.toEditor(chart([hold(1,480,1,960),flip(2,961,0,'right')])));
  assert.throws(()=>Chart2D.toEditor(chart([hold(1,480,1,960),tap(2,960,1)])),/Hold 区間/);
});

test('duration checks use BPM time and the 100 ms judgment window',()=>{
  const data=chart([hold(1,960,0,1920)],{durationSeconds:1.1,audioOffsetMs:400,scrolls:[{tick:0,speed:10}]});
  assert.doesNotThrow(()=>Chart2D.toEditor(data));
  assert.throws(()=>Chart2D.toEditor({...data,durationSeconds:1.0999}),/0.1 秒/);
  assert.throws(()=>Chart2D.toEditor({...data,bpms:[{tick:0,bpm:120},{tick:0,bpm:150}]}),/重複/);
  assert.throws(()=>Chart2D.toEditor({...data,bpms:[{tick:1,bpm:120}]}),/Tick 0/);
});

test('old mechanics and malformed 2D fields are rejected without normalization',()=>{
  const data=chart([tap(1,960,0)]);
  for(const patch of [
    {stops:[{tick:960}]},{scrolls:[{tick:0,speed:1,endTick:960}]},{extensions:[]},{audioOffsetMs:null},
    ...['shift','scramble','pair_swap'].map(type=>({notes:[{...data.notes[0],type}]})),
    {notes:[{...flip(1,960,0,'right'),steps:1}]},{notes:[tap(1,2147483648,0)]}
  ]) assert.throws(()=>Chart2D.toEditor({...data,...patch}));
  const editor=Chart2D.toEditor(data);
  editor.timing.stops.push({tick:960});
  assert.throws(()=>Chart2D.createExport(editor),/旧形式/);
});
