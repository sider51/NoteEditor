import { ChartTimeline } from './math';
import { cloneJson, isInt32, type Chart, type Scroll, type Easing, type Issue } from './types';
import { validateChart } from './validation';
export interface ProfileSegment {
 startTick:number;endTick:number;startSpeed:number;speedControl:number;endSpeed:number;
 visualStart:number;visualControl1:number;visualControl2:number;visualEnd:number;
}
export function visualProfile(timeline:ChartTimeline,startTick:number,endTick:number):ProfileSegment[] {
 if(!Number.isFinite(startTick)||!Number.isFinite(endTick)||startTick<0||endTick<=startTick)throw new RangeError('曲線の表示範囲が不正です。');
 const boundaries=[startTick,...timeline.segments.flatMap(s=>[s.startTick,s.endTick]).filter(t=>t>startTick&&t<endTick),endTick];
 const ticks=[...new Set(boundaries)].sort((a,b)=>a-b);
 return ticks.slice(0,-1).map((start,i)=>{
  const end=ticks[i+1],mid=(start+end)/2;
  // Speed is quadratic in Tick; V is cubic within each BPM/phase segment.
  // These Bezier controls reproduce that polynomial exactly, without numeric integration.
  const a=timeline.scrollSpeedAtTick(start),b=timeline.scrollSpeedAtTick(end,'before'),m=timeline.scrollSpeedAtTick(mid);
  const visualStart=timeline.visualTimeAtTick(start),visualEnd=timeline.visualTimeAtTick(end);
  const seconds=timeline.toSeconds(end)-timeline.toSeconds(start);
  return {startTick:start,endTick:end,startSpeed:a,speedControl:2*m-(a+b)/2,endSpeed:b,
   visualStart,visualControl1:visualStart+seconds*a/3,visualControl2:visualEnd-seconds*b/3,visualEnd};
 });
}
export type ScrollPreset='decelerate'|'stop'|'accelerate'|'normal'|'custom';
export interface ScrollRangeOptions {
 startTick:number;endTick:number;preset:ScrollPreset;easing:Easing;startSpeed?:number;endSpeed?:number;
 initialStep?:'oneTick'|'requireMatch';
}
export interface ScrollProposal {
 chart?:Chart;removed:Scroll[];added:Scroll[];errors:Issue[];warnings:Issue[];startSpeed:number;
 expand?:{startTick:number;endTick:number};rampStart?:number;
}
export function createScrollProposal(source:Chart,options:ScrollRangeOptions):ScrollProposal {
 const {startTick:start,endTick:end,preset,easing}=options;
 const result:ScrollProposal={removed:[],added:[],errors:[],warnings:[],startSpeed:1};
 const error=(type:string,message:string,tick:number|null=(isInt32(start)?start:null))=>result.errors.push({severity:'error',type,tick,message});
 if(!isInt32(start)||!isInt32(end)||end<=start){error('range','範囲は0以上のInt32 Tickで、終了を開始より後にしてください。');return result;}
 if(!['decelerate','stop','accelerate','normal','custom'].includes(preset)){error('preset','不明なプリセットです。');return result;}
 const timeline=new ChartTimeline(source.bpms,source.scrolls);
 const active=timeline.scrollSpeedAtTick(start);result.startSpeed=active;
 let a=start,b=end;
 for(;;){
  const crossing=(source.scrolls??[]).filter(s=>s.endTick&&s.tick<=b&&s.endTick>=a&&((s.tick<a&&s.endTick>a)||(s.tick<=b&&s.endTick>b)));
  const nextA=Math.min(a,...crossing.map(s=>s.tick)),nextB=Math.max(b,...crossing.map(s=>s.endTick!));
  if(a===nextA&&b===nextB)break;a=nextA;b=nextB;
 }
 if(a!==start||b!==end){result.expand={startTick:a,endTick:b};error('crossing-ramp','選択端をまたぐランプがあります。ランプ全体を含む範囲へ広げてください。');return result;}
 result.removed=(source.scrolls??[]).filter(s=>s.tick>=start&&s.tick<=end).map(s=>({...s}));
 if(preset==='stop')result.added=[{tick:start,speed:0},{tick:end,speed:timeline.scrollSpeedAtTick(end)}];
 else if(preset==='normal')result.added=[{tick:start,speed:1}];
 else {
  const from=preset==='accelerate'?0:preset==='custom'?(options.startSpeed??active):active;
  const target=preset==='decelerate'?0:preset==='custom'?(options.endSpeed??1):1;
  if(!Number.isFinite(from)||Math.abs(from)>10||!Number.isFinite(target)||Math.abs(target)>10){
   error('scroll','開始・終了速度は-10〜10の有限数で指定してください。');return result;
  }
  let rampStart=start;
  if(from!==active){
   if(options.initialStep!=='oneTick'){error('initial-speed','開始速度が現在の有効倍率と異なります。');return result;}
   rampStart=start+1;result.added.push({tick:start,speed:from});
   if(rampStart>=end){error('range','瞬時変更の1 tick後からランプを作るため、2 tick以上の範囲が必要です。');return result;}
  }
  result.rampStart=rampStart;
  result.added.push({tick:rampStart,speed:target,endTick:end,easing});
 }
 const chart=cloneJson(source);
 chart.scrolls=[...(source.scrolls??[]).filter(s=>s.tick<start||s.tick>end).map(s=>({...s})),...result.added].sort((a,b)=>a.tick-b.tick);
 const issues=validateChart(chart,{allowEmptyNotes:true});
 result.errors=issues.filter(i=>i.severity==='error');result.warnings=issues.filter(i=>i.severity==='warning');
 if(!result.errors.length)result.chart=chart;
 return result;
}
