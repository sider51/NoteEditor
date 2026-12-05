import {isObject,type Chart} from './types';
/** Editor-only display metadata. No chart/timing semantics are changed. */
export function gridOffsetTicks(chart:Pick<Chart,'extensions'>):number {
 const e=chart.extensions?.noteEditor;
 return isObject(e)&&Number.isSafeInteger(e.gridOffsetTicks)?e.gridOffsetTicks as number:0;
}
export function setGridOffsetTicks(chart:Chart,value:number):void {
 if(!Number.isSafeInteger(value))throw new RangeError('グリッドオフセットは整数Tickで指定してください。');
 const extensions=chart.extensions??={};
 if(extensions.noteEditor!==undefined&&!isObject(extensions.noteEditor))throw new Error('extensions.noteEditorはオブジェクトで指定してください。既存の値は上書きしません。');
 const editor=extensions.noteEditor??={} as Record<string,unknown>;
 (editor as Record<string,unknown>).gridOffsetTicks=value;
}

export const snapEditorTick=(tick:number,step:number,offset=0)=>Math.max(0,Math.round((tick-offset)/step)*step+offset);
