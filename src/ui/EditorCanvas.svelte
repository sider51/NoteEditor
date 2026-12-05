<script lang="ts">
  import { onMount } from 'svelte';
  import {gridOffsetTicks,snapEditorTick,type NoteKind,type Note} from '../core';
  import {NoteRenderer} from './note-renderer';
  import type { EditorDocument } from '../editor/document';
  import type { AudioPlayer } from '../audio/player';
  import { editorGeometry as geometry, snappedTick } from '../editor/geometry';
  let { document:doc, player, revision, tool, kind, snap, scale, bottomTick, onedit, onview, onseek, onframe, onheight, onscroll }:
    { document:EditorDocument;player:AudioPlayer;revision:number;tool:string;kind:NoteKind;snap:number;scale:number;bottomTick:number;
      onedit:()=>void;onview:(bottom:number,scale:number)=>void;onseek:(tick:number,commit?:boolean)=>void;onframe:()=>void;onheight:(height:number)=>void;onscroll:(index:number)=>void }=$props();
  import {overviewRange,overviewTick,overviewY,waveformEnvelope} from '../editor/overview';
  let canvas:HTMLCanvasElement;
  let width=0,height=0,dirty=true,renderer:NoteRenderer;
  let hover:{tick:number;slot:number}|null=null;
  let scrollHits:{index:number;x:number;y:number;w:number;h:number}[]=[];
  const snapAt=(tick:number)=>snapEditorTick(tick,snap,gridOffsetTicks(doc.chart));
  let gesture:{mode:string;x:number;y:number;tick:number;slot:number;endTick:number;endSlot:number;ids:Set<number>;ctrl:boolean}|null=null;
  let pendingSwap:{tick:number;slot:number}|null=null;
  let lastFrame=0,overviewDrag=false;
  let overviewBitmap:HTMLCanvasElement|undefined,cacheWave:unknown,cacheTimeline:unknown,cacheKey='';
  const swapPartners=$derived.by(()=>{
    revision;const waiting=new Map<string,Note>(),partners=new Map<number,Note>();
    for(const note of doc.chart.notes)if(note.type==='swap'){const other=waiting.get(note.pair!);if(other){partners.set(note.id,other);partners.set(other.id,note);}else waiting.set(note.pair!,note);}
    return partners;
  });
  const range=()=>overviewRange(doc.timeline,doc.chart.durationSeconds,player.duration,doc.chart.audioOffsetMs??0);
  function navigateOverview(y:number,commit=false){
    const g=geo(),tick=overviewTick(y,g.plotHeight,range());
    onview(tick-g.plotHeight/(2*scale),scale);onseek(tick,commit);dirty=true;
  }
  function drawOverview(context:CanvasRenderingContext2D,g:ReturnType<typeof geometry>){
    const extent=range(),wave=player.waveform,dpr=window.devicePixelRatio||1;
    const key=[g.overviewWidth,g.plotHeight,dpr,extent.start,extent.end,doc.chart.audioOffsetMs??0].join(':');
    if(!overviewBitmap||cacheWave!==wave||cacheTimeline!==doc.timeline||cacheKey!==key){
      overviewBitmap??=window.document.createElement('canvas');
      overviewBitmap.width=Math.ceil(g.overviewWidth*dpr);overviewBitmap.height=Math.ceil(g.plotHeight*dpr);
      const c=overviewBitmap.getContext('2d')!;c.scale(dpr,dpr);
      c.fillStyle='#191919';c.fillRect(0,0,g.overviewWidth,g.plotHeight);
      c.strokeStyle='#414141';c.lineWidth=1;c.beginPath();c.moveTo(.5,0);c.lineTo(.5,g.plotHeight);c.stroke();
      const center=g.overviewWidth/2,half=(g.overviewWidth-17)/2;
      if(wave){
        const values=waveformEnvelope(doc.timeline,wave,doc.chart.audioOffsetMs??0,extent,g.plotHeight);
        c.fillStyle='#848484';c.beginPath();
        for(let y=0;y<values.length;y++)c.lineTo(center-values[y]*half,y);
        for(let y=values.length-1;y>=0;y--)c.lineTo(center+values[y]*half,y);
        c.closePath();c.fill();
      }else{c.fillStyle='#686868';c.font='9px system-ui';c.textAlign='center';c.fillText('音声なし',center,17);}
      cacheWave=wave;cacheTimeline=doc.timeline;cacheKey=key;
    }
    context.save();context.beginPath();context.rect(g.overviewLeft,0,g.overviewWidth,g.plotHeight);context.clip();
    context.drawImage(overviewBitmap,g.overviewLeft,0,g.overviewWidth,g.plotHeight);
    const clamp=(v:number)=>Math.max(0,Math.min(g.plotHeight,v));
    const top=clamp(overviewY(g.tick(0),g.plotHeight,extent)),bottom=clamp(overviewY(g.tick(g.plotHeight),g.plotHeight,extent));
    context.fillStyle='rgba(255,255,255,.08)';context.fillRect(g.overviewLeft+3,top,g.overviewWidth-6,Math.max(1,bottom-top));
    context.strokeStyle='#a0a0a0';context.lineWidth=1;context.strokeRect(g.overviewLeft+3.5,top+.5,g.overviewWidth-7,Math.max(1,bottom-top-1));
    const cursor=clamp(overviewY(doc.cursorTick,g.plotHeight,extent));
    context.strokeStyle='#f0f0f0';context.lineWidth=1.5;context.beginPath();context.moveTo(g.overviewLeft+3,cursor);context.lineTo(width-2,cursor);context.stroke();
    context.restore();
    canvas.dataset.overview=JSON.stringify({left:g.overviewLeft,width:g.overviewWidth,height:g.plotHeight,startTick:extent.start,endTick:extent.end,viewportTop:top,viewportBottom:bottom,cursorY:cursor,wave:!!wave});
  }
  const geo=()=>geometry({width,height,bottomTick,scale});
  const point=(event:PointerEvent)=>{const box=canvas.getBoundingClientRect();return{x:event.clientX-box.left,y:event.clientY-box.top};};
  function hit(x:number,y:number):Note|undefined {
    const g=geo();
    return doc.chart.notes.toReversed().find(n=>{
      const nx=g.x(doc.slot(n)),ny=g.y(n.tick),tail=n.type==='hold'?g.y(n.endTick!):ny;
      return Math.abs(x-nx)<Math.min(52,g.spacing*.4)&&(Math.abs(y-ny)<Math.max(12,Math.min(104,g.spacing*.75)*.14)||(n.type==='hold'&&y<ny&&y>tail&&Math.abs(x-nx)<g.spacing*.21));
    });
  }
  function down(event:PointerEvent) {
    if(event.button!==0&&event.button!==2)return;
    event.preventDefault();canvas.focus();canvas.setPointerCapture(event.pointerId);
    const {x,y}=point(event),g=geo(),tick=snapAt(g.tick(y)),slot=g.slot(x);
    hover=x>=46&&x<g.left+g.fieldWidth&&y>=0&&y<g.plotHeight?{tick,slot}:null;
    if(x>=g.overviewLeft){overviewDrag=true;navigateOverview(y);return;}
    const eventHit=scrollHits.toReversed().find(h=>x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h);
    if(eventHit){onscroll(eventHit.index);return;}
    if(x<46||event.altKey){onseek(tick);return;}
    if(slot<0||slot>5||y>g.plotHeight)return;
    if(doc.floating){doc.floating.tick=tick;doc.floating.slot=slot;doc.commitPaste();onedit();dirty=true;return;}
    const note=hit(x,y);
    if(event.button===2||tool==='erase') {
      gesture={mode:'erase',x,y,tick,slot,endTick:tick,endSlot:slot,ids:new Set(note?[note.id]:[]),ctrl:false};dirty=true;return;
    }
    if(tool==='pen') {
      if(kind==='swap'){
        if(!pendingSwap){pendingSwap={tick,slot};doc.status='同じ時刻で交換する、もう一方のレーンを選んでください。';onedit();}
        else{doc.add(kind,pendingSwap.tick,pendingSwap.slot,undefined,slot);pendingSwap=null;onedit();}
      }else if(kind==='hold')gesture={mode:'hold',x,y,tick,slot,endTick:tick,endSlot:slot,ids:new Set(),ctrl:false};
      else{doc.add(kind,tick,slot);onedit();}
      dirty=true;return;
    }
    const ctrl=event.ctrlKey||event.metaKey;
    if(note){
      if(ctrl&&doc.selection.has(note.id)){for(const n of doc.chart.notes.filter(n=>n.id===note.id||(note.type==='swap'&&n.pair===note.pair)))doc.selection.delete(n.id);}
      else if(!doc.selection.has(note.id))doc.selectPair(note.id,ctrl);
      gesture={mode:'move',x,y,tick,slot,endTick:tick,endSlot:slot,ids:new Set(doc.selection),ctrl};
      onedit();
    }else gesture={mode:'rect',x,y,tick,slot,endTick:tick,endSlot:slot,ids:new Set(doc.selection),ctrl};
    dirty=true;
  }
  function move(event:PointerEvent) {
    const p=point(event),layout=geo(),slot=layout.slot(p.x);
    hover=p.x>=46&&p.x<layout.left+layout.fieldWidth&&p.y>=0&&p.y<layout.plotHeight?{tick:snapAt(layout.tick(p.y)),slot}:null;
    if(doc.floating&&hover){doc.floating.tick=hover.tick;doc.floating.slot=hover.slot;}
    dirty=true;
    canvas.style.cursor=p.x>=layout.overviewLeft||scrollHits.some(h=>p.x>=h.x&&p.x<=h.x+h.w&&p.y>=h.y&&p.y<=h.y+h.h)?'pointer':'default';
    if(overviewDrag){navigateOverview(point(event).y);return;}
    if(!gesture)return;
    const {x,y}=point(event),g=geo();
    gesture.endTick=snapAt(g.tick(y));gesture.endSlot=Math.max(0,Math.min(5,g.slot(x)));
    if(gesture.mode==='erase'){const note=hit(x,y);if(note)gesture.ids.add(note.id);}
    dirty=true;
  }
  function up(event:PointerEvent) {
    if(overviewDrag){navigateOverview(point(event).y,true);overviewDrag=false;return;}
    const active=gesture;if(!active)return;
    move(event);gesture=null;
    if(active.mode==='hold'){
      const start=Math.min(active.tick,active.endTick),end=Math.max(active.tick,active.endTick);
      if(end>start)doc.add('hold',start,active.slot,end);else doc.status='Holdは始点から終点までドラッグしてください。';
      onedit();
    }else if(active.mode==='erase'){if(active.ids.size)doc.deleteIds([...active.ids]);onedit();}
    else if(active.mode==='move'){
      if(Math.hypot(event.clientX-canvas.getBoundingClientRect().left-active.x,event.clientY-canvas.getBoundingClientRect().top-active.y)>3)
        doc.moveSelection(active.endTick-active.tick,active.endSlot-active.slot);
      onedit();
    }else{
      const g=geo(),a=Math.min(active.tick,active.endTick),b=Math.max(active.tick,active.endTick),lo=Math.min(active.slot,active.endSlot),hi=Math.max(active.slot,active.endSlot);
      const ids=doc.chart.notes.filter(n=>{const slot=doc.slot(n);return slot>=lo&&slot<=hi&&n.tick<=b&&(n.type==='hold'?n.endTick!:n.tick)>=a;}).map(n=>n.id);
      doc.select(ids,active.ctrl);
      if(Math.abs(active.endTick-active.tick)<snap&&Math.abs(g.y(active.tick)-g.y(active.endTick))<4)doc.cursorTick=active.tick;
      onedit();
    }
    dirty=true;
  }
  function wheel(event:WheelEvent) {
    event.preventDefault();
    if(event.ctrlKey||event.metaKey){
      const y=event.clientY-canvas.getBoundingClientRect().top,anchor=geo().tick(y),next=Math.max(.025,Math.min(1.5,scale*Math.exp(-event.deltaY*.002)));
      onview(anchor-(height-32-y)/next,next);
    }else onview(Math.max(-960,bottomTick-event.deltaY/scale),scale);
    dirty=true;
  }
  function draw() {
    const context=canvas.getContext('2d');if(!context)return;
    const dpr=window.devicePixelRatio||1;
    context.setTransform(dpr,0,0,dpr,0,0);
    context.fillStyle='#121212';context.fillRect(0,0,width,height);
    if(height<=32||width<=0){delete canvas.dataset.overview;return;}
    const g=geo(),top=g.tick(0),bottom=g.tick(g.plotHeight);
    context.save();context.beginPath();context.rect(0,0,g.overviewLeft,g.plotHeight);context.clip();
    const offset=gridOffsetTicks(doc.chart),first=Math.floor((bottom-offset)/snap)*snap+offset,lines=(top-first)/snap,drawStep=snap*Math.max(1,Math.ceil(lines/1800));
    context.strokeStyle='#232323';context.lineWidth=1;context.beginPath();
    for(let tick=first;tick<=top;tick+=drawStep)if((tick-offset)%960!==0){const y=Math.round(g.y(tick))+.5;context.moveTo(46,y);context.lineTo(g.left+g.fieldWidth,y);}
    context.stroke();
    // Draw beats independently so decimating dense subdivisions never drops a bar.
    context.font='11px system-ui';context.textBaseline='middle';context.textAlign='right';
    const gridLines:number[]=[];
    for(let tick=Math.ceil((bottom-offset)/960)*960+offset;tick<=top;tick+=960){
      const y=Math.round(g.y(tick))+.5,bar=(tick-offset)%3840===0;gridLines.push(tick);
      context.strokeStyle=bar?'#737373':'#373737';context.lineWidth=bar?1.6:1;
      context.beginPath();context.moveTo(46,y);context.lineTo(g.left+g.fieldWidth,y);context.stroke();
      context.fillStyle=bar?'#d0d0d0':'#747474';context.fillText(bar?String((tick-offset)/3840+1):String(Math.floor((tick-offset)/3840)+1)+'.'+String(((tick-offset)%3840+3840)%3840/960+1),38,y);
    }
    for(let slot=0;slot<6;slot++){context.strokeStyle='#3b3b3b';context.lineWidth=1;context.beginPath();context.moveTo(Math.round(g.x(slot))+.5,0);context.lineTo(Math.round(g.x(slot))+.5,g.plotHeight);context.stroke();}
    for(const e of doc.exchanges.history.slice(1)){
      const y=g.y(e.tick);if(y<-12||y>height+12)continue;
      context.fillStyle='rgba(204,204,204,.20)';
      for(const [a,b]of e.lanes){const x1=g.x(e.before.indexOf(a)),x2=g.x(e.before.indexOf(b));context.fillRect(Math.min(x1,x2),y-6,Math.abs(x2-x1),12);}
    }
    const drawNote=(n:Note,x:number,y:number,tail:number,alpha=1,selected=false,ghost=false)=>{
      const w=Math.min(104,g.spacing*.75);
      if(n.type==='hold'){renderer.ribbon(context,x,y,x,tail,g.spacing,false,alpha);renderer.note(context,'tail',x,tail,g.spacing*.535,alpha);}
      const art=renderer.note(context,n.type,x,y,w,alpha);
      if(n.type==='swap'&&!ghost){
        // Editor-only hatch leaves the original red/white sprite visible.
        context.save();context.beginPath();context.rect(x-art.width/2,y-art.height*.29,art.width,art.height*.58);context.clip();context.strokeStyle='rgba(255,255,255,.28)';context.lineWidth=1.2;context.beginPath();for(let i=-art.width;i<art.width;i+=8){context.moveTo(x+i,y+art.height/2);context.lineTo(x+i+art.height,y-art.height/2);}context.stroke();context.restore();
        const other=swapPartners.get(n.id),dir=other?Math.sign(doc.slot(other)-doc.slot(n)):0;
        context.strokeStyle='#f3c8ca';context.lineWidth=2.2;context.beginPath();const tip=x+dir*(art.width/2+8);context.moveTo(tip-dir*7,y-7);context.lineTo(tip,y);context.lineTo(tip-dir*7,y+7);context.stroke();
      }
      if(selected){context.strokeStyle='#eee';context.lineWidth=1.2;context.setLineDash([3,3]);context.strokeRect(x-art.width/2-4,Math.max(-20,tail)-art.height/2-4,art.width+8,y-Math.max(-20,tail)+art.height+8);context.setLineDash([]);}
    };
    for(const n of doc.chart.notes){const y=g.y(n.tick),tail=n.type==='hold'?g.y(n.endTick!):y;if(y<-40||tail>g.plotHeight+40)continue;drawNote(n,g.x(doc.slot(n)),y,tail,1,doc.selection.has(n.id));}
    if(doc.floating){for(const n of doc.pasteGhosts)drawNote(n,g.x(n.slot),g.y(n.tick),g.y(n.endTick??n.tick),.48,false,true);}
    else if(tool==='pen'&&hover&&!gesture&&hover.slot>=0&&hover.slot<6)drawNote({id:-1,tick:hover.tick,lane:0,type:kind,endTick:hover.tick+snap},g.x(hover.slot),g.y(hover.tick),g.y(kind==='hold'?hover.tick+snap:hover.tick),.38,false,true);
    canvas.dataset.gridLines=JSON.stringify(gridLines);canvas.dataset.gridOffset=String(offset);canvas.dataset.noteArt=String(renderer.ready);canvas.dataset.artError=renderer.error;
    canvas.dataset.ghosts=JSON.stringify(doc.floating?doc.pasteGhosts.map(n=>({type:n.type,tick:n.tick,endTick:n.endTick,slot:n.slot})):gesture?.mode==='hold'?[{type:'hold',tick:Math.min(gesture.tick,gesture.endTick),endTick:Math.max(gesture.tick,gesture.endTick),slot:gesture.slot}]:hover&&tool==='pen'?[{type:kind,...hover}]:[]);
    if(pendingSwap){context.strokeStyle='#ffffff';context.setLineDash([3,4]);const y=g.y(pendingSwap.tick);context.strokeRect(g.x(pendingSwap.slot)-22,y-7,44,14);context.beginPath();context.moveTo(g.left,y);context.lineTo(g.left+g.fieldWidth,y);context.stroke();context.setLineDash([]);}
    if(gesture){
      context.strokeStyle='#d0d0d0';context.lineWidth=1;context.setLineDash([4,4]);
      if(gesture.mode==='hold'){const start=Math.min(gesture.tick,gesture.endTick),end=Math.max(gesture.tick,gesture.endTick);drawNote({id:-1,type:'hold',tick:start,lane:0,endTick:end},g.x(gesture.slot),g.y(start),g.y(end),.5,false,true);}
      else if(gesture.mode==='rect'){const a=g.x(Math.min(gesture.slot,gesture.endSlot))-g.spacing/2,b=g.x(Math.max(gesture.slot,gesture.endSlot))+g.spacing/2;context.strokeRect(Math.min(a,b),Math.min(g.y(gesture.tick),g.y(gesture.endTick)),Math.abs(b-a),Math.abs(g.y(gesture.tick)-g.y(gesture.endTick)));}
      else if(gesture.mode==='move'){
        const delta=gesture.endTick-gesture.tick,ds=gesture.endSlot-gesture.slot;
        context.globalAlpha=.65;
        for(const n of doc.selectedNotes){const x=g.x(doc.slot(n)+ds),y=g.y(n.tick+delta);context.strokeRect(x-24,y-6,48,12);}
        context.globalAlpha=1;
      }
      context.setLineDash([]);
    }
    // One shared data source with the timing table and analytic curves.
    context.font='10px system-ui';context.textAlign='left';scrollHits=[];
    for(const [index,event] of (doc.chart.scrolls??[]).entries()){
      const y=g.y(event.tick),end=event.endTick?g.y(event.endTick):y,x=g.left+g.fieldWidth+4,w=g.overviewLeft-x-3;
      if(Math.max(y,end)<0||Math.min(y,end)>g.plotHeight)continue;
      const from=doc.timeline.scrollSpeedAtTick(event.tick,'before'),top=Math.max(0,Math.min(y,end)),bottom=Math.min(g.plotHeight,Math.max(y,end));
      if(event.endTick){context.fillStyle='rgba(205,214,225,.10)';context.fillRect(x,top,w,Math.max(1,bottom-top));context.strokeStyle='#9099a5';context.lineWidth=1.4;context.beginPath();context.moveTo(x+1,top);context.lineTo(x+1,bottom);context.stroke();}
      const labelY=Math.max(12,Math.min(g.plotHeight-27,y+14));context.fillStyle='#d7dce2';context.fillText('×'+(event.endTick?from:event.speed),x+4,labelY,w-6);
      if(event.endTick)context.fillText('→ ×'+event.speed,x+4,labelY+13,w-6);
      const hitY=Math.max(0,Math.min(top,labelY-12));scrollHits.push({index,x,y:hitY,w,h:Math.max(28,Math.max(bottom,labelY+(event.endTick?16:4))-hitY)});
    }
    canvas.dataset.scrollLabels=JSON.stringify((doc.chart.scrolls??[]).map((event,index)=>({index,tick:event.tick,endTick:event.endTick,from:event.endTick?doc.timeline.scrollSpeedAtTick(event.tick,'before'):event.speed,to:event.speed})));
    const cursor=g.y(doc.cursorTick);context.strokeStyle='#f2f2f2';context.lineWidth=2;context.beginPath();context.moveTo(44,cursor);context.lineTo(g.left+g.fieldWidth,cursor);context.stroke();
    context.fillStyle='#f2f2f2';context.beginPath();context.moveTo(34,cursor-5);context.lineTo(44,cursor);context.lineTo(34,cursor+5);context.closePath();context.fill();
    for(const event of doc.chart.bpms){const y=g.y(event.tick);if(y>0&&y<g.plotHeight){context.fillStyle='#c0c0c0';context.textAlign='left';context.fillText(String(event.bpm),g.left+g.fieldWidth+8,y);}}
    context.restore();
    drawOverview(context,g);
    context.fillStyle='#1b1b1b';context.fillRect(0,g.plotHeight,width,32);context.fillStyle='#b0b0b0';context.textAlign='center';
    for(let slot=0;slot<6;slot++)context.fillText(String(slot+1),g.x(slot),g.plotHeight+16);
    context.fillStyle='#a0a0a0';context.font='10px system-ui';context.fillText('全曲',g.overviewLeft+g.overviewWidth/2,g.plotHeight+16);
    canvas.dataset.scale=String(scale);canvas.dataset.bottomTick=String(bottomTick);
  }
  $effect(()=>{revision;scale;bottomTick;snap;if(doc.floating&&hover){doc.floating.tick=hover.tick;doc.floating.slot=hover.slot;}dirty=true;});
  $effect(()=>{kind;tool;pendingSwap=null;gesture=null;dirty=true;});
  onMount(()=>{
    renderer=new NoteRenderer(()=>dirty=true);
    const resize=new ResizeObserver(()=>{const box=canvas.getBoundingClientRect();width=box.width;height=box.height;onheight(height);const dpr=window.devicePixelRatio||1;canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);dirty=true;});resize.observe(canvas);
    let handle=0;
    const frame=(time:number)=>{
      if(player.playing){doc.cursorTick=doc.timeline.tickForAudioTime(player.position,doc.chart.audioOffsetMs??0);if(!overviewDrag)onview(doc.cursorTick-(height-32)*.15/scale,scale);dirty=true;}
      if(dirty&&width&&height){draw();dirty=false;}
      if(time-lastFrame>50){lastFrame=time;onframe();}
      handle=requestAnimationFrame(frame);
    };
    handle=requestAnimationFrame(frame);
    canvas.addEventListener('wheel',wheel,{passive:false});
    return()=>{renderer.dispose();resize.disconnect();cancelAnimationFrame(handle);canvas.removeEventListener('wheel',wheel);if(overviewBitmap){overviewBitmap.width=0;overviewBitmap.height=0;overviewBitmap=undefined;}};
  });
</script>
<canvas bind:this={canvas} tabindex="0" aria-label="6レーンの譜面編集グリッド。左ルーラーと右の全曲波形でシーク、Vで選択、Bで配置、Eで消去。"
  onpointerleave={()=>{hover=null;dirty=true;}} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={()=>{gesture=null;if(overviewDrag)onseek(doc.cursorTick,true);overviewDrag=false;dirty=true;}}
  oncontextmenu={event=>event.preventDefault()} onkeydown={event=>{if(event.key==='Escape'){if(doc.floating){event.preventDefault();doc.cancelPaste();onedit();}gesture=null;if(overviewDrag)onseek(doc.cursorTick,true);overviewDrag=false;pendingSwap=null;dirty=true;}}}></canvas>
<style>
  canvas{display:block;width:100%;height:100%;min-width:0;min-height:0;outline:none;touch-action:none}
  canvas:focus-visible{outline:1px solid #aaa;outline-offset:-2px}
</style>
