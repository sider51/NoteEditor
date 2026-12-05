import {tickToY,yToTick} from '../core';
export interface Viewport {width:number;height:number;bottomTick:number;scale:number}
export function geometry(view:Viewport) {
 const plotHeight=view.height-32,extent=view.bottomTick+plotHeight/view.scale;
 const fieldWidth=Math.min(720,Math.max(240,view.width-100)),left=52+(view.width-52-fieldWidth)/2,spacing=fieldWidth/6;
 return {left,spacing,fieldWidth,plotHeight,x:(slot:number)=>left+(slot+.5)*spacing,
   slot:(x:number)=>Math.floor((x-left)/spacing),
   y:(tick:number)=>tickToY(tick,extent,view.scale,true),
   tick:(y:number)=>yToTick(y,extent,view.scale,true)};
}
export const snappedTick=(tick:number,step:number)=>Math.max(0,Math.round(tick/step)*step);

/** Editing reserves only the ruler, timing labels and the waveform overview.
 * The default geometry above stays unchanged for the falling/game preview. */
export function editorGeometry(view:Viewport) {
 const base=geometry(view),overviewWidth=view.width<500?60:76;
 const overviewLeft=Math.max(0,view.width-overviewWidth),left=46;
 const fieldWidth=Math.max(1,overviewLeft-left-48),spacing=fieldWidth/6;
 return {...base,left,fieldWidth,spacing,overviewLeft,overviewWidth,
  x:(slot:number)=>left+(slot+.5)*spacing,
  slot:(x:number)=>Math.floor((x-left)/spacing)};
}
