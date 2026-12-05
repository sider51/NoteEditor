const chart=(notes=[{id:1,tick:960,lane:0,type:'tap'}],extra={})=>({format:'re-inverse-2d',version:2,resolution:960,laneCount:6,durationSeconds:10,bpms:[{tick:0,bpm:120}],notes,...extra});
const tap=(id,tick,lane)=>({id,tick,lane,type:'tap'});
const swap=(id,tick,a,b,pair='A')=>[a,b].map((lane,i)=>({id:id+i,tick,lane,type:'swap',pair}));
const hold=(id,tick,lane,endTick)=>({id,tick,lane,type:'hold',endTick});
module.exports={chart,tap,swap,hold,close:(a,b)=>require('node:assert/strict').ok(Math.abs(a-b)<1e-11,a+' != '+b)};
