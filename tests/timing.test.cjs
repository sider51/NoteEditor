const test=require('node:test'),a=require('node:assert/strict');
const {ChartTimeline,tickToY,yToTick,parseChart,serializeChart,validateChart,DIFFICULTIES}=require('../.test-dist/core');
const {chart,tap,close}=require('./helpers.cjs');
test('port: BPM, integrated scroll, offset handoff',()=>{
 const t=new ChartTimeline([{tick:0,bpm:120},{tick:1920,bpm:240}],[{tick:960,speed:.5},{tick:2880,speed:2}]);
 [0.5,1,1.25,1.5].forEach((x,i)=>a.equal(t.toSeconds((i+1)*960),x));
 [.5,.75,.875,1.375].forEach((x,i)=>a.equal(t.visualTimeAtTick((i+1)*960),x));
 a.equal(t.audioTimeForTick(1920,-120),.88);a.equal(t.tickForAudioTime(.88,-120),1920);
});
test('port: simultaneous BPM and scroll boundary',()=>{const t=new ChartTimeline([{tick:0,bpm:120},{tick:960,bpm:240}],[{tick:960,speed:2}]);a.equal(t.toSeconds(1920),.75);a.equal(t.visualTimeAtTick(1920),1);});
test('port: inverted editing coordinates reversible',()=>{a.ok(tickToY(0,10000,.1)>tickToY(960,10000,.1));a.equal(yToTick(tickToY(3840,10000,.1),10000,.1),3840);});
test('port: export keeps events, rejects missing BPM without inventing it',()=>{const c=chart(undefined,{scrolls:[]});a.deepEqual(parseChart(serializeChart(c)),c);a.throws(()=>serializeChart(chart(undefined,{bpms:[]})));});
test('port: duplicate/invalid timing rejected; v2 zero is legal',()=>{a.throws(()=>new ChartTimeline([{tick:0,bpm:120},{tick:0,bpm:140}]));a.throws(()=>new ChartTimeline([{tick:0,bpm:0}]));a.equal(new ChartTimeline([{tick:0,bpm:120}],[{tick:0,speed:0}]).visualTimeAtTick(960),0);});
test('port: three analytic ramp checks and unchanged judgment time',()=>{for(const [easing,v]of [['linear',.75],['inQuad',2/3],['outQuad',5/6]]){const t=new ChartTimeline([{tick:0,bpm:120}],[{tick:0,endTick:960,speed:2,easing}]);close(t.visualTimeAtTick(960),v);a.equal(t.toSeconds(960),.5);a.equal(t.visualTimeAtTick(-960),-.5);}});
test('port: ramp integration splits at BPM',()=>{const t=new ChartTimeline([{tick:0,bpm:120},{tick:480,bpm:240}],[{tick:0,endTick:960,speed:2,easing:'linear'},{tick:960,speed:.75}]);a.equal(t.visualTimeAtTick(960),.53125);a.equal(t.visualTimeAtTick(1920),.71875);a.equal(t.toSeconds(960),.375);});
test('port: malformed ramps and overlap rejected, step survives',()=>{
 for(const scrolls of [[{tick:0,endTick:960,speed:2},{tick:480,speed:1}],[{tick:960,endTick:960,speed:2}],[{tick:0,speed:2,easing:'linear'}],[{tick:0,endTick:960,speed:2,easing:'bad'}]])a.throws(()=>new ChartTimeline([{tick:0,bpm:120}],scrolls));
 a.deepEqual(parseChart(serializeChart(chart(undefined,{scrolls:[{tick:0,speed:1}]}))).scrolls,[{tick:0,speed:1}]);
});
test('port: native six lanes distinct from legacy Scramble and fixed difficulties',()=>{a.ok(validateChart(chart([{id:1,tick:0,lane:6,type:'scramble'}])).some(i=>i.severity==='error'));a.deepEqual(Object.keys(DIFFICULTIES),['low','mid','high','sp']);});
test('v2 stop freezes V, reverse decreases V; note arrival remains time based',()=>{const t=new ChartTimeline([{tick:0,bpm:120}],[{tick:960,speed:0},{tick:1920,speed:-1},{tick:2880,speed:1}]);a.equal(t.visualTimeAtTick(960),t.visualTimeAtTick(1800));a.ok(t.visualTimeAtTick(2700)<t.visualTimeAtTick(2000));const at=t.toSeconds(3840);a.equal(t.toVisualTime(at)-t.visualTimeAtTick(3840),0);});
test('v2 default parity, ramp lead-in, late ramp and BPM inverse',()=>{const bpms=[{tick:0,bpm:123},{tick:479,bpm:197}];const x=new ChartTimeline(bpms),y=new ChartTimeline(bpms,[]);for(let tick=-960;tick<10000;tick+=37){a.equal(x.visualTimeAtTick(tick),y.visualTimeAtTick(tick));close(x.toTick(x.toSeconds(tick)),tick);}const t=new ChartTimeline([{tick:0,bpm:120}],[{tick:0,endTick:960,speed:-1,easing:'inQuad'}]);a.equal(t.toVisualTime(-.5),-.5);close(t.visualTimeAtTick(960),1/6);});
test('v2 abs speed, integer overflow and phase event boundaries',()=>{for(const s of [{tick:0,speed:10.1},{tick:0,speed:-10.1},{tick:2147483648,speed:1},{tick:0,speed:NaN},{tick:0,speed:1,endTick:-1}])a.throws(()=>new ChartTimeline([{tick:0,bpm:120}],[s]));a.doesNotThrow(()=>new ChartTimeline([{tick:0,bpm:120}],[{tick:0,speed:10,endTick:960},{tick:960,speed:-10,endTick:0}]));});
