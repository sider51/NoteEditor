const test=require('node:test'),a=require('node:assert/strict');
const {geometry,editorGeometry}=require('../.test-dist/editor/geometry');
const {overviewRange,overviewY,overviewTick,waveformEnvelope}=require('../.test-dist/editor/overview');
const {ChartTimeline}=require('../.test-dist/core');
test('M1.1 editing rails fill available width; preview projection stays identical',()=>{
 for(const width of [400,700,1400]){
  const view={width,height:900,bottomTick:-480,scale:.13},g=editorGeometry(view),p=geometry(view);
  a.equal(p.fieldWidth,Math.min(720,Math.max(240,width-100)));a.equal(p.left,52+(width-52-p.fieldWidth)/2);
  a.equal(g.fieldWidth,g.overviewLeft-46-48);a.equal(g.x(5)<g.overviewLeft,true);
  for(let slot=0;slot<6;slot++){a.equal(g.slot(g.x(slot)),slot);a.ok(g.x(slot)>46);}
  for(const tick of [0,960,3840]){a.ok(Math.abs(g.tick(g.y(tick))-tick)<1e-9);a.equal(g.y(tick),p.y(tick));}
 }
 a.ok(editorGeometry({width:1400,height:900,bottomTick:0,scale:.1}).fieldWidth>1000);
});
test('M1.1 overview uses the complete audio/chart range and handles signed offsets',()=>{
 const t=new ChartTimeline([{tick:0,bpm:120},{tick:1920,bpm:240}]);
 for(const offset of [-250,0,250]){
  const range=overviewRange(t,3,8,offset);
  a.ok(range.start<=t.tickForAudioTime(0,offset));a.ok(range.end>=t.tickForAudioTime(8,offset));a.ok(range.end>=t.toTick(3));
  for(const tick of [0,960,3000,range.end])a.equal(overviewTick(overviewY(tick,600,range),600,range),Math.round(tick));
 }
 const noAudio=overviewRange(t,3,0,0);a.equal(noAudio.start,0);a.equal(noAudio.end,t.toTick(3));
});
test('M1.1 overview navigation clamps outside coordinates and preserves M1 cursor bounds',()=>{
 const range={start:-240,end:9600};
 a.equal(overviewTick(-100,700,range),9600);a.equal(overviewTick(800,700,range),0);
 a.equal(overviewTick(overviewY(3840,700,range),700,range),3840);
 const top=overviewY(4800,700,range),bottom=overviewY(1920,700,range);a.ok(top<bottom);
});
test('M1.1 waveform reduction preserves narrow peaks and follows BPM mapping, not V',()=>{
 const t=new ChartTimeline([{tick:0,bpm:120},{tick:960,bpm:240}],[{tick:0,speed:-1}]),peaks=new Float32Array(200);peaks[37]=.95;peaks[130]=.7;
 const range={start:0,end:t.toTick(2)},wave={peaks,binsPerSecond:100},r=waveformEnvelope(t,wave,0,range,20);
 a.equal(r.length,20);a.ok(r.some(v=>v>.94));a.ok(r.some(v=>v>.69&&v<.8));
 const unchanged=waveformEnvelope(new ChartTimeline(t.bpms),wave,0,range,20);
 a.deepEqual(r,unchanged);
});
