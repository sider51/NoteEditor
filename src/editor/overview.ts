import {ChartTimeline,INT32_MAX} from '../core';
export interface OverviewRange {start:number;end:number}
export interface Envelope {peaks:ArrayLike<number>;binsPerSecond:number}
export function overviewRange(timeline:ChartTimeline,chartDuration:number,audioDuration:number,offsetMs:number):OverviewRange{
 const finite=(v:number,fallback:number)=>Number.isFinite(v)?v:fallback;
 const audioStart=audioDuration>0?finite(timeline.tickForAudioTime(0,offsetMs),0):0;
 const audioEnd=audioDuration>0?finite(timeline.tickForAudioTime(audioDuration,offsetMs),0):0;
 const chartEnd=finite(timeline.toTick(chartDuration),INT32_MAX);
 return {start:Math.min(0,audioStart),end:Math.max(1,chartEnd,audioEnd)};
}
export const overviewY=(tick:number,height:number,range:OverviewRange)=>(range.end-tick)/(range.end-range.start)*height;
export function overviewTick(y:number,height:number,range:OverviewRange):number{
 const ratio=Math.max(0,Math.min(1,y/Math.max(1,height)));
 // Editor cursors retain M1's nonnegative Tick convention; preroll audio remains visible.
 return Math.max(0,Math.round(range.end-ratio*(range.end-range.start)));
}
export function waveformEnvelope(timeline:ChartTimeline,wave:Envelope,offsetMs:number,range:OverviewRange,height:number):Float32Array{
 const rows=Math.max(1,Math.ceil(height)),values=new Float32Array(rows),span=range.end-range.start;
 for(let y=0;y<rows;y++){
  const top=range.end-y/rows*span,bottom=range.end-(y+1)/rows*span;
  const from=Math.max(0,Math.floor(timeline.audioTimeForTick(bottom,offsetMs)*wave.binsPerSecond));
  const to=Math.min(wave.peaks.length,Math.ceil(timeline.audioTimeForTick(top,offsetMs)*wave.binsPerSecond));
  let peak=0;
  for(let i=from;i<to;i++){const value=wave.peaks[i];if(Number.isFinite(value))peak=Math.max(peak,Math.min(1,Math.abs(value)));}
  values[y]=peak;
 }
 return values;
}
