<script lang="ts">
 import {visualProfile,ChartTimeline,type Chart,type ProfileSegment} from '../core';
 let {chart,candidate,startTick,endTick,onrange,rangeStart,rangeEnd}:{chart:Chart;candidate?:Chart;startTick:number;endTick:number;onrange:(start:number,end:number)=>void;rangeStart?:number;rangeEnd?:number}=$props();
 const width=280,height=108,left=36,right=8,top=10,bottom=22;
 let hover=$state<number|null>(null),dragStart:number|null=null;
 let timeline=$derived(new ChartTimeline(chart.bpms,chart.scrolls));
 let proposalTimeline=$derived(candidate?new ChartTimeline(candidate.bpms,candidate.scrolls):undefined);
 let readTimeline=$derived(proposalTimeline??timeline);
 let segments=$derived(visualProfile(timeline,startTick,Math.max(startTick+1,endTick)));
 let proposed=$derived(proposalTimeline?visualProfile(proposalTimeline,startTick,Math.max(startTick+1,endTick)):[]);
 const x=(tick:number)=>left+(tick-startTick)/(Math.max(startTick+1,endTick)-startTick)*(width-left-right);
 function calculateBounds(kind:'speed'|'visual'){
  const values=[...segments,...proposed].flatMap(s=>kind==='speed'?[s.startSpeed,s.speedControl,s.endSpeed]:[s.visualStart,s.visualControl1,s.visualControl2,s.visualEnd]);
  let min=Math.min(...values),max=Math.max(...values);if(kind==='speed'){min=Math.min(0,min);max=Math.max(0,max);}if(max-min<1e-8){min-=.5;max+=.5;}return {min,max};
 }
 let speedBounds=$derived(calculateBounds('speed')),visualBounds=$derived(calculateBounds('visual'));
 const bounds=(kind:'speed'|'visual')=>kind==='speed'?speedBounds:visualBounds;
 const y=(value:number,kind:'speed'|'visual')=>{const b=bounds(kind);return top+(b.max-value)/(b.max-b.min)*(height-top-bottom);};
 function path(rows:ProfileSegment[],kind:'speed'|'visual'){
  return rows.map((s,i)=>{
   const a=x(s.startTick),b=x(s.endTick),start=kind==='speed'?s.startSpeed:s.visualStart;
   const prefix=(i?'L':'M')+a+' '+y(start,kind);
   return prefix+(kind==='speed'?' Q'+(a+b)/2+' '+y(s.speedControl,kind)+' '+b+' '+y(s.endSpeed,kind):
    ' C'+(a+(b-a)/3)+' '+y(s.visualControl1,kind)+' '+(a+(b-a)*2/3)+' '+y(s.visualControl2,kind)+' '+b+' '+y(s.visualEnd,kind));
  }).join(' ');
 }
 function tickAt(event:PointerEvent){const r=event.currentTarget as SVGSVGElement,b=r.getBoundingClientRect(),at=(event.clientX-b.left)/b.width*width;return Math.max(0,startTick+(at-left)/(width-left-right)*(endTick-startTick));}
 function down(event:PointerEvent){dragStart=tickAt(event);(event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);}
 function up(event:PointerEvent){if(dragStart===null)return;const tick=tickAt(event);if(Math.abs(tick-dragStart)>=1)onrange(Math.min(tick,dragStart),Math.max(tick,dragStart));dragStart=null;}
 let cursor=$derived(Math.max(startTick,Math.min(endTick,hover??startTick)));
</script>
<div class="scroll-curves">
 <div class="curve-legend"><span>{candidate?'実線：変更案 ／ 破線：現在':'現在のScroll'}</span><span>横軸 Tick</span></div>
 {#each (['speed','visual'] as const) as kind}
  <div class="curve-title"><span>{kind==='speed'?'速度倍率':'累積 V（秒）'}</span><output>{bounds(kind).max.toFixed(3)}</output></div>
  <svg viewBox={'0 0 '+width+' '+height} aria-label={kind==='speed'?'Scroll速度曲線':'累積V曲線'} role="img" data-curve={kind}
    onpointerdown={down} onpointerup={up} onpointercancel={()=>dragStart=null} onpointermove={event=>hover=tickAt(event)} onpointerleave={()=>hover=null}>
    <line x1={left} x2={width-right} y1={y(0,kind)} y2={y(0,kind)} class="zero"/>
    {#if rangeStart!==undefined&&rangeEnd!==undefined}<rect x={Math.max(left,x(rangeStart))} y={top} width={Math.max(0,Math.min(width-right,x(rangeEnd))-Math.max(left,x(rangeStart)))} height={height-top-bottom} class="selection"/>{/if}
    <path d={path(segments,kind)} class:before={!!candidate} class="profile"/>
    {#if candidate}<path d={path(proposed,kind)} class="proposal"/>{/if}
    <line x1={x(cursor)} x2={x(cursor)} y1={top} y2={height-bottom} class="cursor"/>
    <text x={left} y={height-4}>{Math.round(startTick)}</text><text x={width-right} y={height-4} text-anchor="end">{Math.round(endTick)}</text>
  </svg>
 {/each}
 <div class="curve-readout">
  <span>Tick {Math.round(cursor)}</span>
  <output id="curve-speed" data-value={readTimeline.scrollSpeedAtTick(cursor)} title={proposalTimeline?'変更案の倍率':'現在の倍率'}>{readTimeline.scrollSpeedAtTick(cursor).toFixed(4)} ×</output>
  <output id="curve-visual" data-value={readTimeline.visualTimeAtTick(cursor)} title={proposalTimeline?'変更案の累積V':'現在の累積V'}>V {readTimeline.visualTimeAtTick(cursor).toFixed(6)}</output>
 </div>
 <span class="curve-end" data-start={startTick} data-end={endTick} data-current-v={timeline.visualTimeAtTick(endTick)} data-proposed-v={proposalTimeline?.visualTimeAtTick(endTick)}>
  終端 V {(proposalTimeline??timeline).visualTimeAtTick(endTick).toFixed(6)}
 </span>
 <p class="hint">曲線を横にドラッグすると時間範囲を選択します。</p>
</div>
<style>
.scroll-curves{border-top:1px solid #383838;padding-top:12px;margin-top:15px}.curve-legend,.curve-title,.curve-readout{display:flex;justify-content:space-between;gap:7px;font-size:10px;color:#999}.curve-title{margin-top:9px;color:#c4c4c4}.curve-readout{font-variant-numeric:tabular-nums;flex-wrap:wrap}.curve-end{font-size:10px;color:#aaa;display:block;text-align:right;margin-top:7px;font-variant-numeric:tabular-nums}svg{width:100%;height:108px;display:block;touch-action:none;cursor:crosshair}.zero{stroke:#444;stroke-width:.7}.profile{stroke:#d4d4d4;fill:none;stroke-width:1.25}.profile.before{stroke:#777;stroke-dasharray:3 4}.proposal{stroke:#fff;fill:none;stroke-width:1.4}.selection{fill:#fff;opacity:.035}.cursor{stroke:#888;stroke-width:.5}text{fill:#888;font-size:9px;font-family:system-ui}.hint{font-size:10px;color:#888;line-height:1.7;margin:8px 0}
</style>
