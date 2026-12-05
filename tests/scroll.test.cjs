const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {ChartTimeline,visualProfile,createScrollProposal,createFallingPreview,parseChart,validateChart}=require('../.test-dist/core');
const {EditorDocument}=require('../.test-dist/editor/document');
const chart=(scrolls=[])=>({format:'re-inverse-2d',version:2,resolution:960,laneCount:6,durationSeconds:6,bpms:[{tick:0,bpm:120}],scrolls,notes:[{id:1,tick:2400,lane:0,type:'tap'}]});
const close=(x,y)=>a.ok(Math.abs(x-y)<1e-11,x+' != '+y);
const cubic=(p,u)=>p.visualStart*(1-u)**3+3*p.visualControl1*(1-u)**2*u+3*p.visualControl2*(1-u)*u*u+p.visualEnd*u**3;
const quad=(p,u)=>p.startSpeed*(1-u)**2+2*p.speedControl*(1-u)*u+p.endSpeed*u*u;
test('M2 analytic speed/V Bezier paths agree with core through BPM boundaries',()=>{
 for(const [easing,end]of [['linear',.75],['inQuad',2/3],['outQuad',5/6]]){
  const t=new ChartTimeline([{tick:0,bpm:120}],[{tick:0,endTick:960,speed:2,easing}]),rows=visualProfile(t,0,960);
  close(rows.at(-1).visualEnd,end);
  for(const p of rows)for(const u of [0,.1,.5,.83,1]){const tick=p.startTick+(p.endTick-p.startTick)*u;close(cubic(p,u),t.visualTimeAtTick(tick));close(quad(p,u),t.scrollSpeedAtTick(tick));}
  const split=new ChartTimeline([{tick:0,bpm:120},{tick:480,bpm:240}],[{tick:0,endTick:960,speed:2,easing}]);
  for(const p of visualProfile(split,0,1200))for(const u of [.15,.62,.9]){const tick=p.startTick+(p.endTick-p.startTick)*u;close(cubic(p,u),split.visualTimeAtTick(tick));close(quad(p,u),split.scrollSpeedAtTick(tick));}
 }
});
test('M2 speed discontinuities and lead-in use the shared segments',()=>{
 const t=new ChartTimeline([{tick:0,bpm:120}],[{tick:0,speed:2},{tick:960,speed:0},{tick:1920,speed:-1}]);
 a.equal(t.scrollSpeedAtTick(-960),2);a.equal(t.scrollSpeedAtTick(960,'before'),2);a.equal(t.scrollSpeedAtTick(960),0);
 const p=visualProfile(t,0,2880);a.equal(p[0].endSpeed,2);a.equal(p[1].startSpeed,0);a.equal(p[1].visualStart,p[1].visualEnd);a.ok(p[2].visualEnd<p[2].visualStart);
});
test('M2 presets, custom and explicit one-tick initial change are valid',()=>{
 for(const preset of ['decelerate','stop','accelerate','normal','custom']){
  const out=createScrollProposal(chart(),{startTick:960,endTick:2880,preset,easing:'outQuad',startSpeed:-1,endSpeed:2,initialStep:'oneTick'});
  a.ok(out.chart,preset);a.deepEqual(validateChart(out.chart).filter(i=>i.severity==='error'),[]);
  if(preset==='accelerate'||preset==='custom'){a.equal(out.added[0].tick,960);a.equal(out.rampStart,961);a.equal(out.added[1].tick,961);}
  if(preset==='stop'){const t=new ChartTimeline(out.chart.bpms,out.chart.scrolls);close(t.visualTimeAtTick(1200),t.visualTimeAtTick(2400));a.ok(out.warnings.some(i=>i.type==='stop-congregation'));}
 }
});
test('M2 too-short ranges, speed bounds, phase conflicts and cancel are non-destructive',()=>{
 const source=chart([{tick:0,speed:2,endTick:1920,easing:'inQuad'}]),before=JSON.stringify(source);
 const conflict=createScrollProposal(source,{startTick:480,endTick:960,preset:'stop',easing:'linear'});
 a.ok(conflict.errors.length);a.deepEqual(conflict.expand,{startTick:0,endTick:1920});
 a.equal(JSON.stringify(source),before);
 for(const opts of [{startTick:1,endTick:2,startSpeed:4,endSpeed:1},{startTick:1,endTick:10,startSpeed:11,endSpeed:1}]){
  const p=createScrollProposal(chart(),{...opts,preset:'custom',easing:'linear',initialStep:'oneTick'});a.equal(p.chart,undefined);a.ok(p.errors.length);
 }
});
test('M2 replacement lists, stop warning, and generation is one Undo command',()=>{
 const c=chart([{tick:0,speed:1},{tick:1200,speed:2},{tick:1920,speed:.5}]);
 const d=new EditorDocument(c),before=d.export(),p=createScrollProposal(c,{startTick:960,endTick:2880,preset:'stop',easing:'linear'});
 a.equal(p.removed.length,2);a.equal(p.added.length,2);
 a.equal(d.execute('range',c=>c.scrolls=p.chart.scrolls),true);const after=d.export();a.notEqual(after,before);a.equal(d.undo(),true);a.equal(d.export(),before);a.equal(d.canUndo,false);d.redo();a.equal(d.export(),after);
});
test('M2 preview stop/reverse/ramp, Swap before snapshot and Hold use core values',()=>{
 const c=parseChart(fs.readFileSync('public/examples/m2-scroll.json','utf8')),p=createFallingPreview(c),t=p.timeline;
 const stopped=p.frame(t.toSeconds(1920)),later=p.frame(t.toSeconds(2200));
 close(stopped.notes.find(n=>n.id===4).headDistance,0);close(later.notes.find(n=>n.id===4).headDistance,0);
 const a0=p.frame(t.toSeconds(4000)).notes.find(n=>n.id===6).headDistance,a1=p.frame(t.toSeconds(4500)).notes.find(n=>n.id===6).headDistance;a.ok(a1>a0);
 const same=p.frame(t.toSeconds(960));a.equal(same.notes.find(n=>n.id===1).slot,0);a.equal(same.notes.find(n=>n.id===1).locked,true);a.equal(same.lanes[0],5);
 a.equal(p.frame(t.toSeconds(961)).notes.find(n=>n.id===4).slot,5);
 const held=p.frame(t.toSeconds(4800)).notes.find(n=>n.id===5);a.equal(held.active,true);a.equal(held.headDistance,0);
 const before=c.notes.map(n=>n.tick);p.frame(0);a.deepEqual(c.notes.map(n=>n.tick),before);
});

test('M2 visible culling permits reverse exit/re-entry without spawning state',()=>{
 const c=chart([{tick:0,speed:-1},{tick:960,speed:1}]);c.notes=[{id:1,tick:1920,lane:0,type:'tap'}];
 const p=createFallingPreview(c),view={minDistance:-.1,maxDistance:.1};
 a.equal(p.frame(0,view).notes.length,1);a.equal(p.frame(p.timeline.toSeconds(480),view).notes.length,0);a.equal(p.frame(p.timeline.toSeconds(1800),view).notes.length,1);
});
test('M2 Swap state uses canonical event seconds even with fractional BPM',()=>{
 const c=chart();c.bpms=[{tick:0,bpm:123}];c.notes=[{id:1,tick:960,lane:0,type:'swap',pair:'A'},{id:2,tick:960,lane:5,type:'swap',pair:'A'},{id:3,tick:1920,lane:0,type:'tap'}];
 const p=createFallingPreview(c),at=p.timeline.toSeconds(960),f=p.frame(at);
 a.equal(f.lanes[0],5);a.equal(f.notes.find(n=>n.id===1).slot,0);a.equal(f.notes.find(n=>n.id===3).slot,5);
 a.throws(()=>p.timeline.scrollSpeedAtTick(NaN));a.throws(()=>p.timeline.scrollSpeedAtTick(Infinity));
});
