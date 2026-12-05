import { ChartError, ChartTimeline, roundTick, cloneJson, validateChart, serializeChart, swapTimeline, slotsBefore, type Chart, type Note, type NoteKind, type Issue } from '../core';
interface Command { label:string; summary:string; before:Chart; after:Chart; selectedBefore:number[]; selectedAfter:number[] }
export class EditorDocument {
  chart:Chart;
  selection=new Set<number>();
  cursorTick=0;
  fileName='new-chart.json';
  status='譜面を開くか、ノーツを配置してください。';
  issues:Issue[]=[];
  private past:Command[]=[];
  private future:Command[]=[];
  private discarded=0;
  private saved='';
  floating:{tick:number;slot:number;factor:number;mirror:boolean;error?:string}|null=null;
  private clipboard:Note[]=[];
  private clipboardSlots=new Map<number,number>();
  private slotCache=new Map<number,number>();
  timeline:ChartTimeline;
  exchanges:ReturnType<typeof swapTimeline>;
  constructor(chart:Chart=EditorDocument.blank()) {
    this.chart=cloneJson(chart);this.timeline=new ChartTimeline(chart.bpms,chart.scrolls);this.exchanges=swapTimeline(chart.notes);this.cacheSlots();
    this.saved=JSON.stringify(this.chart);
  }
  static blank(durationSeconds=180):Chart {return {format:'re-inverse-2d',version:2,resolution:960,laneCount:6,durationSeconds,bpms:[{tick:0,bpm:120}],scrolls:[],notes:[]};}
  get dirty(){return JSON.stringify(this.chart)!==this.saved;}
  get hasClipboard(){return this.clipboard.length>0;}
  get historyPosition(){return this.past.length;}
  get history(){return [{label:'開始時点',summary:this.discarded>0?'保持している履歴の開始':'この譜面を開いた時点'},...[...this.past,...this.future.toReversed()].map(c=>({label:c.label,summary:c.summary}))];}
  goToHistory(index:number):boolean {
    if(!Number.isInteger(index)||index<0||index>this.past.length+this.future.length)return false;
    const original=this.past.length;
    while(this.past.length>index)this.undo();while(this.past.length<index)this.redo();
    return original!==index;
  }
  static recoverable(chart:Chart):boolean {
    // Invalid paste drafts remain recoverable, but never relax file import/export validation.
    const allowed=new Set(['duplicate-head','hold-end','hold-overlap','hold-exchange','swap-conflict','note-duration','note-value']);
    const notes=chart?.notes;
    if(!Array.isArray(notes)||notes.some(n=>!n||!Number.isSafeInteger(n.tick)||n.tick<0||!Number.isInteger(n.id)||n.id<0||n.id>2147483647||!Number.isInteger(n.lane)||n.lane<0||n.lane>5||(n.type==='hold'&&(!Number.isSafeInteger(n.endTick)||n.endTick!<0))))return false;
    return !validateChart(chart,{allowEmptyNotes:true}).some(i=>i.severity==='error'&&!allowed.has(i.type));
  }
  get canUndo(){return this.past.length>0;}
  get canRedo(){return this.future.length>0;}
  get selectedNotes(){return this.chart.notes.filter(n=>this.selection.has(n.id));}
  markExported(){this.saved=JSON.stringify(this.chart);}
  restoreDirty(value:boolean){this.saved=value?'':JSON.stringify(this.chart);}
  select(ids:number[],add=false){if(!add)this.selection.clear();for(const id of ids)this.selection.add(id);}
  selectPair(id:number,add=false){const n=this.chart.notes.find(n=>n.id===id);this.select(n?.type==='swap'?this.chart.notes.filter(x=>x.type==='swap'&&x.pair===n.pair).map(x=>x.id):[id],add);}
  slot(note:Note){return this.slotCache.get(note.id)??slotsBefore(this.exchanges,note.tick).indexOf(note.lane);}
  private cacheSlots(){this.slotCache=new Map(this.chart.notes.map(n=>[n.id,slotsBefore(this.exchanges,n.tick).indexOf(n.lane)]));}
  logicalLane(slot:number,tick:number){return slotsBefore(this.exchanges,tick)[slot];}
  private refresh(){this.timeline=new ChartTimeline(this.chart.bpms,this.chart.scrolls);this.exchanges=swapTimeline(this.chart.notes);this.cacheSlots();}
  execute(label:string,edit:(chart:Chart)=>void,selectedAfter?:number[],draft=false):boolean {
    const before=this.chart,after=cloneJson(before);
    try {
      edit(after);
      const issues=validateChart(after,{allowEmptyNotes:true});
      this.issues=issues.filter(i=>i.severity==='error');
      if(this.issues.length&&!((draft||validateChart(before,{allowEmptyNotes:true}).some(i=>i.severity==='error'))&&EditorDocument.recoverable(after))){this.status=this.issues.map(i=>(i.tick===null?'':'Tick '+i.tick+': ')+i.message).join(' / ');return false;}
      if(JSON.stringify(before)===JSON.stringify(after))return false;
      const selectedBefore=[...this.selection],next=selectedAfter??selectedBefore.filter(id=>after.notes.some(n=>n.id===id));
      // Retain only changed items in history; large charts share unchanged notes.
      for(const key of ['notes','bpms','scrolls'] as const){
        const oldItems=before[key],newItems=after[key];
        if(!oldItems||!newItems)continue;
        const prior=new Map(oldItems.map(item=>[key==='notes'?(item as Note).id:item.tick,item]));
        const shared=newItems.map(item=>{
          const old=prior.get(key==='notes'?(item as Note).id:item.tick);
          return old&&JSON.stringify(old)===JSON.stringify(item)?old:item;
        });
        (after as unknown as Record<string,unknown>)[key]=shared.every((item,i)=>item===oldItems[i])&&shared.length===oldItems.length?oldItems:shared;
      }
      if(Object.hasOwn(before,"extensions")&&JSON.stringify(before.extensions)===JSON.stringify(after.extensions))after.extensions=before.extensions;
      this.past.push({label,summary:describe(before,after),before,after,selectedBefore,selectedAfter:next});
      if(this.past.length>128){this.past.shift();this.discarded++;}
      this.future=[];this.chart=after;this.selection=new Set(next);this.refresh();this.status=label+(this.issues.length?'（検証エラーあり・書き出し不可）':'');return true;
    }catch(error){this.status=error instanceof Error?error.message:String(error);return false;}
  }
  add(kind:NoteKind,tick:number,slot:number,endTick?:number,secondSlot?:number):boolean {
    const id=this.chart.notes.reduce((n,x)=>Math.max(n,x.id),0)+1;
    const lane=this.logicalLane(slot,tick),ids=kind==='swap'?[id,id+1]:[id];
    return this.execute(kind+'を配置',c=>{
      if(kind==='swap')c.notes.push({id,tick,lane,type:kind,pair:'swap-'+id},{id:id+1,tick,lane:this.logicalLane(secondSlot??slot,tick),type:kind,pair:'swap-'+id});
      else c.notes.push({id,tick,lane,type:kind,...(kind==='hold'?{endTick}: {})} as Note);
    },ids);
  }
  deleteIds(ids:number[]):boolean {
    const selected=this.chart.notes.filter(n=>ids.includes(n.id)),pairs=new Set(selected.filter(n=>n.type==='swap').map(n=>n.pair));
    return this.execute('ノーツを削除',c=>{c.notes=c.notes.filter(n=>!ids.includes(n.id)&&!(n.type==='swap'&&pairs.has(n.pair)));},[]);
  }
  deleteSelection(){return this.deleteIds([...this.selection]);}
  private expandedSelection():Note[] {
    const pairs=new Set(this.selectedNotes.filter(n=>n.type==='swap').map(n=>n.pair));
    return this.chart.notes.filter(n=>this.selection.has(n.id)||(n.type==='swap'&&pairs.has(n.pair)));
  }
  moveSelection(deltaTick:number,deltaSlot=0):boolean {
    const selected=this.expandedSelection(),ids=selected.map(n=>n.id),original=new Map(selected.map(n=>[n.id,n]));
    return this.execute('ノーツを移動',c=>{
      for(const n of c.notes)if(ids.includes(n.id)){n.tick+=deltaTick;if(n.type==='hold')n.endTick!+=deltaTick;}
      for(const n of c.notes.filter(n=>ids.includes(n.id)).sort((a,b)=>a.tick-b.tick||a.id-b.id)){
        const slot=this.slot(original.get(n.id)!)+deltaSlot;
        if(slot<0||slot>5)throw new Error('移動先が6レーンの範囲外です。');
        n.lane=slotsBefore(swapTimeline(c.notes),n.tick)[slot];
      }
    },ids);
  }
  editSelected(tick:number,lane:number,endTick?:number):boolean {
    const notes=this.expandedSelection();
    if(!notes.length)return false;
    if(notes.length>1)return this.moveSelection(tick-Math.min(...notes.map(n=>n.tick)));
    const id=notes[0].id;
    return this.execute('ノーツの値を変更',c=>{const n=c.notes.find(n=>n.id===id)!;n.tick=tick;n.lane=lane;if(n.type==='hold')n.endTick=endTick;});
  }
  editSwapPair(tick:number,firstLane:number,secondLane:number):boolean {
    const first=this.selectedNotes[0];
    if(!first||first.type!=='swap')return false;
    const pair=this.chart.notes.filter(n=>n.type==='swap'&&n.pair===first.pair).sort((a,b)=>a.id-b.id);
    if(pair.length!==2)return false;
    return this.execute('Swapペアを変更',c=>{for(const n of c.notes)if(n.id===pair[0].id||n.id===pair[1].id){n.tick=tick;n.lane=n.id===pair[0].id?firstLane:secondLane;}});
  }
  mirror():boolean {
    const selected=this.expandedSelection(),ids=selected.map(n=>n.id),original=new Map(selected.map(n=>[n.id,n]));
    return this.execute('左右反転',c=>{
      for(const n of c.notes.filter(n=>ids.includes(n.id)).sort((a,b)=>a.tick-b.tick||a.id-b.id)){
        const target=5-this.slot(original.get(n.id)!);
        n.lane=slotsBefore(swapTimeline(c.notes),n.tick)[target];
      }
    });
  }
  copy():number {const selected=this.expandedSelection();this.clipboard=cloneJson(selected);this.clipboardSlots=new Map(selected.map(n=>[n.id,this.slot(n)]));this.status=selected.length+'ノーツをコピー';return selected.length;}
  beginPaste(factor=1):boolean {
    if(!Number.isFinite(factor)||factor<=0){this.status='倍率は正の有限数で指定してください。';return false;}
    if(!this.clipboard.length){this.status='コピーしたノーツがありません。';return false;}
    const anchor=this.clipboard.toSorted((a,b)=>a.tick-b.tick||a.id-b.id)[0];
    if(this.clipboard.some(n=>[n.tick,...(n.type==='hold'?[n.endTick!]:[])].some(t=>!Number.isSafeInteger(this.cursorTick+roundTick((t-anchor.tick)*factor))))){this.status='伸縮後のTickを安全に表現できません。倍率を小さくしてください。';return false;}
    this.floating={tick:this.cursorTick,slot:this.clipboardSlots.get(anchor.id)!,factor,mirror:false};
    this.status='貼り付け位置をクリック / 左右反転で切替 / Escで取消';return true;
  }
  cancelPaste(){this.floating=null;this.status='貼り付けを取り消しました。';}
  flipPaste(){if(this.floating){this.floating.mirror=!this.floating.mirror;delete this.floating.error;}}
  get pasteGhosts(){
    const f=this.floating;if(!f)return [];
    const anchor=this.clipboard.toSorted((a,b)=>a.tick-b.tick||a.id-b.id)[0],origin=anchor.tick,anchorSlot=this.clipboardSlots.get(anchor.id)!;
    return this.clipboard.map(n=>({...n,tick:f.tick+roundTick((n.tick-origin)*f.factor),...(n.type==='hold'?{endTick:f.tick+roundTick((n.endTick!-origin)*f.factor)}:{}),slot:f.slot+(this.clipboardSlots.get(n.id)!-anchorSlot)*(f.mirror?-1:1)}));
  }
  commitPaste():boolean {
    const f=this.floating;if(!f)return false;
    const ok=this.pasteNotes(f.tick,f.factor,false,f.slot,f.mirror,true);if(ok)this.floating=null;else f.error=this.status;return ok;
  }
  paste(atTick=this.cursorTick):boolean {return this.pasteNotes(atTick,1,false);}
  pasteScaled(factor:number,atTick=this.cursorTick):boolean {
    if(!Number.isFinite(factor)||factor<=0){this.status='倍率は正の有限数で指定してください。';return false;}
    return this.pasteNotes(atTick,factor,true);
  }
  private pasteNotes(atTick:number,factor:number,draft:boolean,targetSlot?:number,mirror=false,strict=false):boolean {
    if(!this.clipboard.length){this.status='コピーしたノーツがありません。';return false;}
    const anchor=this.clipboard.toSorted((a,b)=>a.tick-b.tick||a.id-b.id)[0],origin=anchor.tick,anchorSlot=this.clipboardSlots.get(anchor.id)!;
    const reserved=new Set(this.chart.notes.filter(n=>n.type==='swap').map(n=>n.pair));
    let id=this.chart.notes.reduce((n,x)=>Math.max(n,x.id),0)+1;
    const pairs=new Map<string,string>(),slots=new Map<number,number>(),notes=this.clipboard.map(n=>{
      const out={...n,id:id++,tick:roundTick((n.tick-origin)*factor)+atTick};
      slots.set(out.id,(targetSlot??anchorSlot)+(this.clipboardSlots.get(n.id)!-anchorSlot)*(mirror?-1:1));
      if(n.type==='hold')out.endTick=roundTick((n.endTick!-origin)*factor)+atTick;
      if(n.type==='swap'){if(!pairs.has(n.pair!)){let key='swap-'+out.id;while(reserved.has(key))key+='x';reserved.add(key);pairs.set(n.pair!,key);}out.pair=pairs.get(n.pair!);}
      return out;
    });
    if(notes.some(n=>!Number.isSafeInteger(n.tick)||n.tick<0||(n.type==='hold'&&(!Number.isSafeInteger(n.endTick)||n.endTick!<0)))){this.status='伸縮後のTickを安全に表現できません。倍率を小さくしてください。';return false;}
    if([...slots.values()].some(s=>s<0||s>5)){this.status='貼り付け先が6レーンの範囲外です。位置か反転を変更してください。';return false;}
    const apply=(c:Chart)=>{
      c.notes.push(...notes);
      for(const n of notes.slice().sort((a,b)=>a.tick-b.tick||a.id-b.id))n.lane=slotsBefore(swapTimeline(c.notes),n.tick)[slots.get(n.id)!];
    };
    if(strict){const candidate=cloneJson(this.chart);apply(candidate);this.issues=validateChart(candidate,{allowEmptyNotes:true}).filter(i=>i.severity==='error');if(this.issues.length){this.status=this.issues.map(i=>(i.tick===null?'':'Tick '+i.tick+': ')+i.message).join(' / ');return false;}}
    return this.execute(factor!==1?'ノーツを時間伸縮して貼り付け（'+factor+'倍）':'ノーツを貼り付け',apply,notes.map(n=>n.id),draft);
  }
  undo():boolean {const c=this.past.pop();if(!c)return false;this.future.push(c);this.chart=c.before;this.selection=new Set(c.selectedBefore);this.refresh();this.status='元に戻す: '+c.label;this.issues=[];return true;}
  redo():boolean {const c=this.future.pop();if(!c)return false;this.past.push(c);this.chart=c.after;this.selection=new Set(c.selectedAfter);this.refresh();this.status='やり直す: '+c.label;this.issues=[];return true;}
  export():string {
    this.issues=validateChart(this.chart);
    const errors=this.issues.filter(i=>i.severity==='error');
    if(errors.length)throw new ChartError(errors);
    return serializeChart(this.chart);
  }
}

function describe(before:Chart,after:Chart):string {
 const prior=new Map(before.notes.map(n=>[n.id,n])),next=new Set(after.notes.map(n=>n.id));
 const added=after.notes.filter(n=>!prior.has(n.id)),removed=before.notes.filter(n=>!next.has(n.id));
 const moved=after.notes.filter(n=>prior.has(n.id)&&JSON.stringify(prior.get(n.id))!==JSON.stringify(n));
 const range=(notes:Note[])=>{const ticks=notes.map(n=>n.tick);return ticks.length?'Tick '+Math.min(...ticks)+(Math.max(...ticks)!==Math.min(...ticks)?' – '+Math.max(...ticks):''):'';};
 if(added.length)return added.length+'ノーツ / '+range(added);
 if(removed.length)return removed.length+'ノーツ / '+range(removed);
 if(moved.length)return moved.length+'ノーツ / '+range(moved.map(n=>prior.get(n.id)!))+' → '+range(moved);
 if(JSON.stringify(before.bpms)!==JSON.stringify(after.bpms))return 'BPM / '+after.bpms.length+'イベント';
 if(JSON.stringify(before.scrolls)!==JSON.stringify(after.scrolls))return 'Scroll / '+(after.scrolls?.length??0)+'イベント';
 return '譜面情報';
}
