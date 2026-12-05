<script lang="ts">
 import {onMount} from 'svelte';
 import {createFallingPreview} from '../core';
 import type {EditorDocument} from '../editor/document';
 import type {AudioPlayer} from '../audio/player';
 import {geometry} from '../editor/geometry';
 import {NoteRenderer} from './note-renderer';
 import {displayRails,exchangeEase,clamp,settle,windowEase,soft} from '../editor/game-visuals';
 let {document:doc,player,revision,onseek,onframe}:{document:EditorDocument;player:AudioPlayer;revision:number;onseek:(tick:number)=>void;onframe:()=>void}=$props();
 let renderer:NoteRenderer,introStart=0,lastSeconds=NaN,lastNow=0,wasPlaying=false;
 let bursts:{slot:number;at:number;seed:number}[]=[];
 let canvas:HTMLCanvasElement,width=0,height=0,handle=0,clock=$state(0),tick=$state(0),v=$state(0),count=$state(0);
 let preview=$derived.by(()=>{revision;return createFallingPreview(doc.chart);});
 let maxTick=$derived(Math.min(2147483647,Math.max(1,Math.floor(doc.timeline.toTick(doc.chart.durationSeconds)))));
 const passages=$derived.by(()=>{revision;return doc.chart.notes.flatMap(n=>[{time:doc.timeline.toSeconds(n.tick),slot:doc.slot(n),seed:n.id},...(n.type==='hold'?[{time:doc.timeline.toSeconds(n.endTick!),slot:doc.slot(n),seed:n.id+100000}]:[])]).sort((a,b)=>a.time-b.time||a.seed-b.seed);});
 const presentation=$derived.by(()=>{revision;const gaps=new Map<number,number>(),prior=new Map<number,typeof doc.chart.notes[number]>(),byId=new Map(doc.chart.notes.map(n=>[n.id,n])),pairs=new Map<string,number>();
  for(const n of doc.chart.notes.toSorted((a,b)=>a.tick-b.tick||a.id-b.id)){const p=prior.get(n.lane);if(p){const gap=Math.max(0,doc.timeline.visualTimeAtTick(n.tick)-doc.timeline.visualTimeAtTick(p.tick));gaps.set(n.id,Math.min(gaps.get(n.id)??Infinity,gap));gaps.set(p.id,Math.min(gaps.get(p.id)??Infinity,gap));}prior.set(n.lane,n);if(n.pair&&!pairs.has(n.pair))pairs.set(n.pair,pairs.size+1);}return {gaps,byId,pairs};});
 function draw(){
  const c=canvas.getContext('2d');if(!c||!width||!height)return;
  const dpr=window.devicePixelRatio||1;c.setTransform(dpr,0,0,dpr,0,0);
  const seconds=doc.timeline.toSeconds(doc.cursorTick),line=height*.83,pace=height*.55,now=performance.now()/1000;
  const data=preview.frame(seconds,{minDistance:(line-height-60)/pace,maxDistance:(line+60)/pace}),g=geometry({width,height,bottomTick:0,scale:1});
  tick=data.tick;clock=seconds;v=data.visualTime;count=data.notes.length;
  const display=displayRails(doc.exchanges,t=>doc.timeline.toSeconds(t),seconds);
  const railX=(lane:number,y:number)=>g.x(display[lane].slot)-display[lane].bend*g.spacing*2*(y-line/2)/Math.max(1,line);
  const delta=seconds-lastSeconds,expected=(now-lastNow)*player.rate,seeked=Number.isFinite(lastSeconds)&&Math.abs(delta-(player.playing?expected:0))>.10;
  if(seeked||!Number.isFinite(lastSeconds))bursts=[];
  else if(player.playing&&delta>=0){for(const event of passages)if((event.time>lastSeconds||(!wasPlaying&&event.time===lastSeconds))&&event.time<=seconds&&(seconds-event.time)/player.rate<.36){bursts.push({slot:event.slot,seed:event.seed,at:now-(seconds-event.time)/player.rate});}}
  bursts=bursts.filter(b=>now-b.at<.36).slice(-24);lastSeconds=seconds;lastNow=now;wasPlaying=player.playing;
  canvas.dataset.visualTime=String(v);canvas.dataset.tick=String(tick);canvas.dataset.noteArt=String(renderer.ready);canvas.dataset.artError=renderer.error;
  canvas.dataset.notes=JSON.stringify(data.notes.map(n=>({id:n.id,slot:n.slot,head:n.headDistance,tail:n.tailDistance,active:n.active,locked:n.locked})));
  canvas.dataset.displayRails=JSON.stringify(display);canvas.dataset.bursts=JSON.stringify(bursts.map(b=>({slot:b.slot,age:now-b.at})));
  const intro=clamp((now-introStart)/1.08);canvas.dataset.intro=String(intro);
  c.fillStyle='#0B1526';c.fillRect(0,0,width,height);c.font='11px system-ui';c.textAlign='center';c.textBaseline='middle';
  for(const event of doc.exchanges.history.slice(1)){
   const remaining=doc.timeline.toSeconds(event.tick)-seconds,age=-remaining/player.rate;
   const alpha=remaining>=0&&remaining<=.8?soft(1-remaining/.8)*.035:age>=0&&age<.32?.12*Math.pow(1-clamp(age/.28),2):0;
   if(alpha<=0)continue;c.fillStyle='rgba(255,94,102,'+alpha+')';for(const pair of event.lanes)for(const lane of pair){const slot=event.before.indexOf(lane);c.fillRect(g.x(slot)-g.spacing/2,0,g.spacing,height);}
  }
  for(let lane=0;lane<6;lane++){
   const stagger=Math.floor(Math.abs(lane-2.5))*.057+(lane>=3?.022:0),p=settle((intro-.18-stagger)/.59),presence=windowEase(intro,.19+stagger,.54+stagger),top=line*(1-p),bottom=line+(height-line)*p*p;
   const x1=railX(lane,top),x2=railX(lane,bottom),length=Math.hypot(x2-x1,bottom-top);
   c.save();c.translate((x1+x2)/2,(top+bottom)/2);c.rotate(-Math.atan2(x2-x1,bottom-top));renderer.rail(c,0,length/2,-length/2,g.spacing,presence);c.restore();
   const crest=windowEase(intro,.23+stagger,.40+stagger)*(1-windowEase(intro,.52+stagger,.73+stagger));renderer.glow(c,x1,top,g.spacing*.34,g.spacing*.58,[.83,.91,1],.65*crest);
  }
  const lineGrow=settle((intro-.30)/.53),lineOpacity=windowEase(intro,.31,.59);
  renderer.glow(c,width/2,line,width*1.12*lineGrow,g.spacing*.19,[.79,.81,.85],.24*lineOpacity);
  c.strokeStyle='rgba(240,245,255,'+.85*lineOpacity+')';c.lineWidth=Math.max(1,g.spacing*.052*.5);c.beginPath();c.moveTo(width/2-width*.49*lineGrow,line);c.lineTo(width/2+width*.49*lineGrow,line);c.stroke();
  for(let slot=0;slot<6;slot++){const x=g.x(slot),stagger=Math.floor(Math.abs(slot-2.5))*.057+(slot>=3?.022:0),target=windowEase(intro,.48+stagger,.75+stagger),keyOpacity=windowEase(intro,.68+stagger,.85+stagger);
   renderer.glow(c,x,line,g.spacing*.60*target,g.spacing*.20,[.84,.86,.9],.22*target);c.fillStyle='rgba(255,255,255,'+.95*target+')';c.fillRect(x-g.spacing*.13*target,line-g.spacing*.029,g.spacing*.26*target,g.spacing*.058);c.fillStyle='rgba(171,201,224,'+.65*keyOpacity+')';c.fillText('SDFJKL'[slot],x,line+g.spacing*.36);
  }
  c.save();c.beginPath();c.rect(0,0,width,height-29);c.clip();
  for(const n of data.notes){
   const head=line-n.headDistance*pace,tail=line-n.tailDistance*pace,x=n.locked?g.x(n.slot):railX(n.lane,head),tx=railX(n.lane,Math.max(0,tail));
   if(Math.max(head,tail)<-60||Math.min(head,tail)>height+60)continue;
   if(n.kind==='hold'){renderer.ribbon(c,x,head,tx,Math.max(0,tail),g.spacing,n.active);if(tail>=0)renderer.note(c,'tail',tx,tail,g.spacing*.535);if(n.active){const note=presentation.byId.get(n.id)!;renderer.hold(c,g.x(doc.slot(note)),line,g.spacing,(seconds-doc.timeline.toSeconds(note.tick))/player.rate,0,height);}}
   const art=renderer.note(c,n.kind,x,head,g.spacing*.75,1,(presentation.gaps.get(n.id)??Infinity)*pace);
   if(n.kind==='swap'){const note=presentation.byId.get(n.id)!;c.fillStyle='rgba(255,255,255,.78)';c.textAlign='left';c.fillText(String(presentation.pairs.get(note.pair!)),x+art.width/2+4,head);}
  }
  for(const hit of bursts)renderer.burst(c,g.x(hit.slot),line,g.spacing,now-hit.at,hit.seed);
  c.restore();
 }
 onMount(()=>{
  renderer=new NoteRenderer(()=>{});introStart=performance.now()/1000;
  const resize=new ResizeObserver(()=>{const r=canvas.getBoundingClientRect();width=r.width;height=r.height;canvas.width=Math.round(width*(devicePixelRatio||1));canvas.height=Math.round(height*(devicePixelRatio||1));});
  resize.observe(canvas);
  let last=0;
  const frame=(time:number)=>{if(player.playing)doc.cursorTick=doc.timeline.tickForAudioTime(player.position,doc.chart.audioOffsetMs??0);draw();if(time-last>50){last=time;onframe();}handle=requestAnimationFrame(frame);};
  handle=requestAnimationFrame(frame);
  return()=>{renderer.dispose();resize.disconnect();cancelAnimationFrame(handle);};
 });
</script>
<div class="falling-preview">
 <div class="preview-readout"><span>落下プレビュー・編集不可{clock>=0&&player.position<0?'／音源開始前':''}</span><span>Tick {Math.round(tick)} ／ V {v.toFixed(4)} ／ {count}ノーツ</span></div>
 <canvas bind:this={canvas} tabindex="0" aria-label="coreの視覚時間と6論理レーン配置による落下プレビュー"></canvas>
 <div class="preview-seek"><label for="preview-seek">位置</label><input id="preview-seek" type="range" min="0" max={maxTick} step="1" value={Math.max(0,Math.round(tick))} onpointerdown={()=>{player.pause();onframe();}} oninput={event=>onseek(Number(event.currentTarget.value))}/><output>{clock.toFixed(3)} 秒</output></div>
</div>
<style>
.falling-preview{display:grid;grid-template-rows:28px minmax(0,1fr) 39px;width:100%;height:100%;min-height:0}.preview-readout{display:flex;justify-content:space-between;gap:15px;padding:0 15px;align-items:center;font-size:10px;color:#999;background:#191919;font-variant-numeric:tabular-nums}canvas{display:block;width:100%;height:100%;min-height:0;outline:none}.preview-seek{display:flex;gap:12px;align-items:center;padding:0 15px;font-size:11px;background:#1b1b1b;color:#aaa}.preview-seek input{flex:1;min-width:0}.preview-seek output{min-width:75px;text-align:right;font-variant-numeric:tabular-nums}
</style>
