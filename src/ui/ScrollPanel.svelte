<script lang="ts">
 import ScrollCurves from './ScrollCurves.svelte';
 import {createScrollProposal,ChartTimeline,type Scroll,type Easing,type ScrollPreset} from '../core';
 import type {EditorDocument} from '../editor/document';
 import {snappedTick} from '../editor/geometry';
 let {document:doc,revision,onchange,windowStart,windowEnd,snap,onframeRange,readonly=false,focusedIndex}:
  {document:EditorDocument;revision:number;onchange:()=>void;windowStart:number;windowEnd:number;snap:number;onframeRange:(start:number,end:number)=>void;readonly?:boolean;focusedIndex?:number}=$props();
 let chart=$derived.by(()=>{revision;return doc.chart;});
 let lastError=$state(''),newTick=$state(0),newSpeed=$state(1),newRamp=$state(false),newEnd=$state(960),newEase=$state<Easing>('linear');
 let rangeOpen=$state(false),start=$state(0),end=$state(960),preset=$state<ScrollPreset>('decelerate'),easing=$state<Easing>('linear'),from=$state(1),target=$state(2);
 // Explicit representation choice: different initial speed requires a distinct tick.
 const initialStep='oneTick' as const;
 let proposal=$derived(rangeOpen?createScrollProposal(chart,{startTick:start,endTick:end,preset,easing,startSpeed:from,endSpeed:target,initialStep}):undefined);
 const events=(rows:Scroll[])=>rows.map(s=>'Tick '+s.tick+(s.endTick?' → '+s.endTick+' / '+(s.easing??'linear'):'')+' / 倍率 '+s.speed);
 function execute(label:string,edit:(chart:typeof doc.chart)=>void){
  if(readonly)return false;
  const ok=doc.execute(label,edit);lastError=!ok&&doc.issues.length?doc.status:'';onchange();return ok;
 }
 function change(index:number,field:string,value:number|string){
  execute('Scrollを変更',c=>{
   const row=c.scrolls![index];
   if(field==='mode'){
    if(value==='ramp'){const next=c.scrolls!.filter(s=>s.tick>row.tick).sort((a,b)=>a.tick-b.tick)[0];row.endTick=Math.min(row.tick+960,next?.tick??2147483647);row.easing='linear';}
    else {delete row.endTick;delete row.easing;}
   }else if(field==='easing')row.easing=value as Easing;
   else (row as unknown as Record<string,number>)[field]=Number(value);
  });
 }
 function input(event:Event,index:number,field:string,old:number|string){
  const element=event.target as HTMLInputElement|HTMLSelectElement,value=field==='easing'||field==='mode'?element.value:Number(element.value);
  change(index,field,value);
  const row=doc.chart.scrolls![index];
  element.value=String(field==='mode'?(row.endTick?'ramp':'instant'):field==='easing'?(row.easing??'linear'):(row as unknown as Record<string,number>)[field]??old);
 }
 function add(){execute('Scrollを追加',c=>(c.scrolls??=[]).push({tick:newTick,speed:newSpeed,...(newRamp?{endTick:newEnd,easing:newEase}:{})}));}
 function selectRange(a:number,b:number){
  if(readonly)return;
  start=snappedTick(a,snap);end=Math.max(start+1,snappedTick(b,snap));from=doc.timeline.scrollSpeedAtTick(start);rangeOpen=true;
 }
 function begin(){selectRange(Math.max(0,Math.round(doc.cursorTick)),Math.max(0,Math.round(doc.cursorTick))+960);}
 function apply(){
  if(!proposal?.chart||readonly)return;
  const scrolls=proposal.chart.scrolls!;
  if(execute('Scroll範囲生成',c=>{c.scrolls=scrolls.map(s=>({...s}));}))rangeOpen=false;
 }
 $effect(()=>{doc;rangeOpen=false;lastError='';});
</script>
<section class="scroll-panel" aria-label="Scroll編集">
 <h2>Scroll</h2>
 <div class="scroll-event-list">
 {#each chart.scrolls??[] as row,i}
  <div class="scroll-event" class:focused={focusedIndex===i} data-scroll-index={i}>
   <div class="event-row">
    <label>Tick<input aria-label={'Scroll '+i+' Tick'} type="number" step="1" value={row.tick} disabled={readonly} onchange={e=>input(e,i,'tick',row.tick)}/></label>
    <label>倍率<input aria-label={'Scroll '+i+' 倍率'} type="number" step=".1" value={row.speed} disabled={readonly} onchange={e=>input(e,i,'speed',row.speed)}/></label>
    <button aria-label={'Scroll '+i+' を削除'} disabled={readonly} onclick={()=>execute('Scrollを削除',c=>{c.scrolls!.splice(i,1);})}>×</button>
   </div>
   <div class="event-row">
    <label>種類<select aria-label={'Scroll '+i+' 種類'} value={row.endTick?'ramp':'instant'} disabled={readonly} onchange={e=>input(e,i,'mode',row.endTick?'ramp':'instant')}><option value="instant">瞬時変更</option><option value="ramp">ランプ</option></select></label>
    {#if row.endTick}
     <label>終了Tick<input aria-label={'Scroll '+i+' 終了Tick'} type="number" step="1" value={row.endTick} disabled={readonly} onchange={e=>input(e,i,'endTick',row.endTick!)}/></label>
    {/if}
   </div>
   {#if row.endTick}<label class="ease-field">easing<select aria-label={'Scroll '+i+' easing'} value={row.easing??'linear'} disabled={readonly} onchange={e=>input(e,i,'easing',row.easing??'linear')}>{#each ['linear','inQuad','outQuad'] as value}<option value={value}>{value}</option>{/each}</select></label>{/if}
  </div>
 {/each}
 </div>
 <div class="new-scroll">
  <div class="event-row"><label>Tick<input id="scroll-tick" type="number" step="1" bind:value={newTick} disabled={readonly}/></label><label>倍率<input id="scroll-value" type="number" step=".1" bind:value={newSpeed} disabled={readonly}/></label></div>
  <div class="event-row"><label>種類<select id="new-scroll-mode" bind:value={newRamp} disabled={readonly}><option value={false}>瞬時変更</option><option value={true}>ランプ</option></select></label>
  {#if newRamp}<label>終了Tick<input id="new-scroll-end" type="number" step="1" bind:value={newEnd} disabled={readonly}/></label>{/if}</div>
  {#if newRamp}<label class="ease-field">easing<select id="new-scroll-easing" bind:value={newEase} disabled={readonly}>{#each ['linear','inQuad','outQuad'] as value}<option value={value}>{value}</option>{/each}</select></label>{/if}
  <button id="add-scroll" disabled={readonly} onclick={add}>Scrollを追加</button>
 </div>
 {#if lastError}<p class="inline-error" role="status">{lastError}</p>{/if}
 <ScrollCurves {chart} candidate={proposal?.chart} startTick={windowStart} endTick={windowEnd} onrange={selectRange} rangeStart={rangeOpen?start:undefined} rangeEnd={rangeOpen?end:undefined}/>
 <button id="begin-range" disabled={readonly} onclick={begin}>範囲生成</button>
 {#if rangeOpen}
  <section class="range-editor" aria-label="Scroll範囲生成">
   <h2>範囲生成</h2>
   <div class="event-row"><label>開始Tick<input id="range-start" type="number" step="1" bind:value={start}/></label><label>終了Tick<input id="range-end" type="number" step="1" bind:value={end}/></label></div>
   <button id="frame-range" onclick={()=>onframeRange(start,end)} disabled={!(end>start)}>選択範囲を表示</button>
   <label>生成<select id="range-preset" bind:value={preset}><option value="decelerate">減速して停止</option><option value="stop">突然の停止</option><option value="accelerate">停止から加速</option><option value="normal">通常速度へ即時復帰</option><option value="custom">カスタム</option></select></label>
   {#if preset==='custom'}<div class="event-row"><label>開始倍率<input id="range-from" type="number" step=".1" bind:value={from}/></label><label>終了倍率<input id="range-target" type="number" step=".1" bind:value={target}/></label></div>{/if}
   {#if !['stop','normal'].includes(preset)}<label>easing<select id="range-easing" bind:value={easing}>{#each ['linear','inQuad','outQuad'] as value}<option value={value}>{value}</option>{/each}</select></label>{/if}
   <p class="hint">開始時の有効倍率：{proposal?.startSpeed.toFixed(4)}<br/>{preset==='stop'?'終了Tickで変更前の有効倍率へ戻します。':preset==='normal'?'開始Tickで1倍へ変更します。':'終了倍率は次のイベントまで継続します。'}</p>
   {#if proposal?.expand}<button id="expand-range" onclick={()=>{start=proposal!.expand!.startTick;end=proposal!.expand!.endTick;from=doc.timeline.scrollSpeedAtTick(start);}}>競合ランプ全体へ広げる</button>{/if}
   {#each proposal?.errors??[] as issue}<p class="inline-error">{issue.message}</p>{/each}
   {#if proposal?.rampStart!==undefined&&proposal.rampStart>start}<p class="hint">Tick {start}で倍率{proposal.added[0]?.speed}へ瞬時変更。ランプ開始はTick {proposal.rampStart}（＋1 tickのずれ）です。</p>{/if}
   <div class="proposal-events"><strong>置き換え {proposal?.removed.length??0}件</strong>{#each events(proposal?.removed??[]) as text}<span>{text}</span>{/each}<strong>生成 {proposal?.added.length??0}件</strong>{#each events(proposal?.added??[]) as text}<span>{text}</span>{/each}</div>
   {#if proposal?.chart}
    <output id="range-end-v" data-value={new ChartTimeline(proposal.chart.bpms,proposal.chart.scrolls).visualTimeAtTick(end)}>終了時 V {new ChartTimeline(proposal.chart.bpms,proposal.chart.scrolls).visualTimeAtTick(end).toFixed(6)}</output>
   {/if}
   {#if proposal?.warnings.length}<p class="hint">警告（変更案全体・適用を妨げません）</p>{/if}
   {#each proposal?.warnings??[] as issue}<p class="range-warning" data-warning={issue.type}>Tick {issue.tick}：{issue.message}</p>{/each}
   <div class="range-actions"><button id="cancel-range" onclick={()=>rangeOpen=false}>キャンセル</button><button id="apply-range" class="primary" disabled={!proposal?.chart||readonly} onclick={apply}>適用</button></div>
  </section>
 {/if}
</section>
<style>
.scroll-panel{margin-top:24px}h2{font-size:11px;font-weight:500;color:#aaa;margin:0 0 12px}.scroll-event{padding:9px 0;border-bottom:1px solid #393939}.event-row{display:flex;gap:7px;align-items:end;margin-bottom:7px}.event-row>label{flex:1;min-width:0}label{display:flex;flex-direction:column;gap:4px;font-size:10px;color:#aaa}input,select{width:100%;min-width:0}.event-row>button{height:29px;padding:4px 8px}.ease-field{flex-direction:row;align-items:center;justify-content:space-between}.ease-field select{width:140px}.new-scroll{margin-top:12px;padding-top:4px}.new-scroll>button{width:100%;margin-top:8px}button{font-size:11px}.inline-error,.range-warning{font-size:11px;line-height:1.7;color:#ddd;margin:10px 0}.range-editor{padding-top:15px;margin-top:15px;border-top:1px solid #494949}.range-editor>label{margin:10px 0}.hint{font-size:10px;color:#999;line-height:1.8}.proposal-events{font-size:10px;display:flex;flex-direction:column;gap:4px;max-height:180px;overflow:auto;color:#999}.proposal-events strong{font-weight:500;color:#ccc;margin-top:7px}#range-end-v{display:block;font-size:11px;color:#ddd;margin-top:12px;font-variant-numeric:tabular-nums}.range-actions{position:sticky;bottom:0;background:#202020;border-top:1px solid #393939;padding:9px 0 5px;z-index:1;display:flex;justify-content:flex-end;gap:7px;margin-top:15px}#begin-range{width:100%}#frame-range{font-size:10px;margin-bottom:5px}
</style>
