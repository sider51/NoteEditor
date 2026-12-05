// Import-only RICF rules. Native charts never accept Flip, Shift or Scramble.
export interface LegacyNote {
  id:number;tick:number;lane:number;type:string;endTick?:number;
  direction?:string;steps?:number;pair?:string;size?:number;[key:string]:unknown;
}
interface Footprint {kind:'pair_swap'|'flip';ids:number[];slots:number[];a:number;b:number}
export interface LegacyState {tick:number;before:number[];after:number[];footprints:Footprint[]}
export interface LegacyLine {history:LegacyState[];errors:string[]}
const normal=():number[]=>[0,1,2,3,4,5];
export const legacyIsLane=(lane:number):boolean=>Number.isInteger(lane)&&lane>=0&&lane<6;
function step(slots:number[],notes:LegacyNote[],tick:number,twoD:boolean) {
  const errors:string[]=[],pair=notes.filter(n=>n.type==='pair_swap'),flips=notes.filter(n=>n.type==='flip');
  const scrambles=notes.filter(n=>n.type==='scramble'),footprints:Footprint[]=[];
  if(scrambles.length) {
    if(notes.length!==1||scrambles[0].lane!==6)errors.push('Tick '+tick+': Scrambleは専用レーン単独で指定してください。');
    return {after:slots.slice().reverse(),errors,footprints};
  }
  const pairs=new Map<string|number|undefined,LegacyNote[]>();
  for(const note of pair){const key=twoD?note.pair:tick;const group=pairs.get(key)||[];group.push(note);pairs.set(key,group);}
  for(const group of pairs.values()) {
    if(group.length!==2){errors.push('Tick '+tick+': Swapは2ノーツ1組で指定してください。');continue;}
    const a=slots.indexOf(group[0].lane),b=slots.indexOf(group[1].lane);
    if(a<0||b<0||a===b)errors.push('Tick '+tick+': Swapのレーンが不正です。');
    else footprints.push({kind:'pair_swap',ids:group.map(n=>n.id),slots:[a,b],a,b});
  }
  for(const flip of flips) {
    const a=slots.indexOf(flip.lane),dir=flip.direction==='left'?-1:flip.direction==='right'?1:0;
    const count=flip.steps??0,b=a+dir*count;
    if(a<0||!dir||!Number.isInteger(count)||count<1||count>(twoD?1:5)||b<0||b>=6) {
      errors.push('ID '+flip.id+' / Tick '+tick+': Flipの移動範囲・方向が不正です。');continue;
    }
    const used:number[]=[];for(let i=Math.min(a,b);i<=Math.max(a,b);i++)used.push(i);
    footprints.push({kind:'flip',ids:[flip.id],slots:used,a,b});
  }
  const occupied=new Map<number,string>();
  for(const f of footprints)for(const slot of f.slots) {
    if(occupied.has(slot))errors.push('Tick '+tick+': 交換対象が重複しています。');
    occupied.set(slot,f.ids.join(', '));
  }
  const after=slots.slice();
  if(!errors.length)for(const f of footprints) {
    if(f.kind==='pair_swap')[after[f.a],after[f.b]]=[slots[f.b],slots[f.a]];
    else {
      const moved=slots[f.a];
      if(f.b>f.a)for(let i=f.a;i<f.b;i++)after[i]=slots[i+1];
      else for(let i=f.a;i>f.b;i--)after[i]=slots[i-1];
      after[f.b]=moved;
    }
  }
  return {after,errors,footprints};
}
export function legacyTimeline(notes:LegacyNote[],twoD=false):LegacyLine {
  let slots=normal();const history:LegacyState[]=[{tick:-1,before:slots.slice(),after:slots.slice(),footprints:[]}],errors:string[]=[];
  if(twoD) {
    const pairTicks=new Map<string|undefined,number>();
    for(const note of notes.filter(n=>n.type==='pair_swap')) {
      if(pairTicks.has(note.pair)&&pairTicks.get(note.pair)!==note.tick)errors.push('Swapのpairが複数Tickにまたがっています。');
      pairTicks.set(note.pair,note.tick);
    }
  }
  const events=new Map<number,LegacyNote[]>();
  for(const note of notes)if(['pair_swap','flip','scramble'].includes(note.type)){const group=events.get(note.tick)||[];group.push(note);events.set(note.tick,group);}
  for(const [tick,group]of [...events].sort((a,b)=>a[0]-b[0])) {
    const result=step(slots,group,tick,twoD);errors.push(...result.errors);
    history.push({tick,before:slots.slice(),after:result.after.slice(),footprints:result.footprints});slots=result.after;
  }
  return {history,errors};
}
export function legacyBefore(history:LegacyState[],tick:number):number[] {
  let result=history[0].after;for(const item of history){if(item.tick>=tick)break;result=item.after;}return result.slice();
}
export function legacyAfter(history:LegacyState[],tick:number):number[] {
  let result=history[0].after;for(const item of history){if(item.tick>tick)break;result=item.after;}return result.slice();
}
export function legacyPreserveLater(oldNotes:LegacyNote[],newNotes:LegacyNote[],editTick:number,excludedIds:number[]=[],twoD=false):string[] {
  const oldLine=legacyTimeline(oldNotes,twoD),oldById=new Map(oldNotes.map(n=>[n.id,n])),excluded=new Set(excludedIds);
  const existing=newNotes.filter(n=>n.tick>editTick&&oldById.has(n.id)&&!excluded.has(n.id)).sort((a,b)=>a.tick-b.tick||a.id-b.id);
  for(const note of existing) {
    if(note.type==='scramble')continue;
    const original=oldById.get(note.id)!;
    const oldSlot=legacyBefore(oldLine.history,original.tick).indexOf(original.lane);
    const next=legacyBefore(legacyTimeline(newNotes,twoD).history,note.tick)[oldSlot];
    if(!legacyIsLane(next))return ['論理レーンへの再配置に失敗しました。'];
    note.lane=next;
  }
  return legacyTimeline(newNotes,twoD).errors;
}
export function validateLegacyHolds(notes:LegacyNote[]):string[] {
  const line=legacyTimeline(notes),errors=line.errors.slice();
  for(const event of line.history.slice(1))for(const footprint of event.footprints)for(const slot of footprint.slots)
    for(const note of notes)if(['hold','shift'].includes(note.type)&&note.lane===event.before[slot]&&note.tick<=event.tick&&event.tick<=Number(note.endTick))
      errors.push('Tick '+event.tick+': Hold判定区間のレーンは交換できません。');
  return errors;
}
