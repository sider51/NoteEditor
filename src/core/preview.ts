import { ChartTimeline } from './math';
import { compileChart } from './format';
import { swapTimeline } from './rules';
import { validateChart } from './validation';
import { ChartError, type Chart, type NoteKind } from './types';
export interface FallingNote {
 id:number;kind:NoteKind;lane:number;slot:number;headDistance:number;tailDistance:number;active:boolean;locked:boolean;
}
export function createFallingPreview(chart:Chart) {
 const errors=validateChart(chart,{allowEmptyNotes:true}).filter(i=>i.severity==='error');
 if(errors.length)throw new ChartError(errors);
 const timeline=new ChartTimeline(chart.bpms,chart.scrolls),exchanges=swapTimeline(chart.notes);
 const compiled=chart.notes.length?compileChart(chart).notes:[];
 const states=exchanges.history.slice(1).map(e=>({time:timeline.toSeconds(e.tick),slots:e.after}));
 return {timeline,exchanges,
  frame(seconds:number,visible?:{minDistance:number;maxDistance:number}):{tick:number;visualTime:number;lanes:number[];notes:FallingNote[]}{
   const tick=timeline.toTick(seconds),visualTime=timeline.toVisualTime(seconds);
   let slots=exchanges.history[0].after;for(const state of states){if(state.time>seconds)break;slots=state.slots;}
   const lanes=[0,1,2,3,4,5].map(lane=>slots.indexOf(lane));
   const notes:FallingNote[]=[];
   for(const n of compiled){
    if((n.type==='hold'?n.endTime:n.time)<seconds)continue;
    const active=n.type==='hold'&&seconds>=n.time,locked=n.lockSlot&&seconds===n.time;
    const headDistance=active?0:n.visualTime-visualTime,tailDistance=n.visualEndTime-visualTime;
    if(visible&&(Math.max(headDistance,tailDistance)<visible.minDistance||Math.min(headDistance,tailDistance)>visible.maxDistance))continue;
    notes.push({id:n.id,kind:n.type,lane:n.lane,slot:locked?n.targetSlot:lanes[n.lane],headDistance,tailDistance,active,locked});
   }
   return {tick,visualTime,lanes,notes};
  }
 };
}
