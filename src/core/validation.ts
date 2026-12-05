import { ChartError, FORMAT, isObject, isInt32, positive, type Chart, type Issue, type Note } from './types';
import {gridOffsetTicks} from './editor-metadata';
import { ChartTimeline } from './math';
import { swapTimeline } from './rules';
export interface ValidationOptions { snapTicks?: number; audioDurationSeconds?: number; allowEmptyNotes?: boolean }
export function validateChart(input: unknown, options: ValidationOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const add = (type: string, tick: number | null, message: string, noteId?: number, severity: 'error' | 'warning' = 'error') =>
    issues.push({ severity, type, tick, message, ...(noteId === undefined ? {} : { noteId }) });
  const fields = (value: unknown, required: string[], optional: string[], label: string, tick: number | null = null): value is Record<string, unknown> => {
    if (!isObject(value)) { add('shape', tick, label + 'はオブジェクトで指定してください。'); return false; }
    for (const key of required) if (!Object.hasOwn(value, key) || value[key] === null) add('required-field', tick, label + '.' + key + 'は必須です。');
    for (const key of Object.keys(value)) if (!required.includes(key) && !optional.includes(key)) add('unknown-field', tick, label + '.' + key + 'は未対応のフィールドです。');
    return true;
  };
  if (!fields(input, ['format','version','resolution','laneCount','durationSeconds','bpms','notes'],
    ['title','level','audioOffsetMs','scrolls','extensions'], '譜面')) return issues;
  if (input.format !== FORMAT || (input.version !== 1 && input.version !== 2)) add('version', null, 're-inverse-2d v1 / v2を指定してください。');
  if (input.resolution !== 960 || input.laneCount !== 6) add('layout', null, '解像度960・6レーンに限定されています。');
  if (!positive(input.durationSeconds)) add('duration', null, '譜面長は正の有限数で指定してください。');
  if (Object.hasOwn(input,'level') && !positive(input.level)) add('level', null, 'levelは正の有限数で指定してください。');
  if (Object.hasOwn(input,'title') && typeof input.title !== 'string') add('title', null, 'titleは文字列で指定してください。');
  if (Object.hasOwn(input,'audioOffsetMs') && (typeof input.audioOffsetMs !== 'number' || !Number.isFinite(input.audioOffsetMs))) add('offset', null, '音声オフセットは有限数で指定してください。');
  if (Object.hasOwn(input,'extensions') && !isObject(input.extensions)) add('extensions', null, 'extensionsはオブジェクトで指定してください。');
  if (!Array.isArray(input.bpms) || !input.bpms.length) add('bpm', null, 'BPMが必要です。');
  if (!Array.isArray(input.notes) || (!input.notes.length && !options.allowEmptyNotes)) add('notes', null, 'ノーツが必要です。');
  if (Object.hasOwn(input,'scrolls') && !Array.isArray(input.scrolls)) add('scroll', null, 'scrollsは配列で指定してください。');
  if (isObject(input.extensions)) {
    const seen = new Set<object>();
    const jsonValue = (value: unknown, depth = 0): boolean => {
      if(depth>64)return false;
      if(value===null||typeof value==='string'||typeof value==='boolean')return true;
      if(typeof value==='number')return Number.isFinite(value);
      if(typeof value!=='object'||seen.has(value))return false;
      seen.add(value);
      const valid=Object.values(value).every(v=>jsonValue(v,depth+1));
      seen.delete(value);return valid;
    };
    if(!jsonValue(input.extensions))add('extensions-json',null,'extensionsは有限数を含むJSON値で指定してください。');
  }
  if (issues.length) return issues;
  const c = input as unknown as Chart;
  const bpmTicks = new Set<number>(), scrollTicks = new Set<number>();
  for (const event of c.bpms) {
    const tick = isObject(event) && isInt32(event.tick) ? event.tick : null;
    if (!fields(event, ['tick','bpm'], [], 'BPM', tick)) continue;
    if (!isInt32(event.tick) || !positive(event.bpm)) add('bpm', tick, 'BPM・Tickが不正です。');
    if (bpmTicks.has(event.tick as number)) add('duplicate-tick', tick, 'BPMのTickが重複しています。');
    bpmTicks.add(event.tick as number);
  }
  if (!bpmTicks.has(0)) add('bpm-zero', 0, 'Tick 0のBPMが必要です。');
  for (const event of c.scrolls || []) {
    const tick = isObject(event) && isInt32(event.tick) ? event.tick : null;
    if (!fields(event, ['tick','speed'], ['endTick','easing'], 'Scroll', tick)) continue;
    if (!isInt32(event.tick) || typeof event.speed !== 'number' || !Number.isFinite(event.speed) || Math.abs(event.speed) > 10)
      add('scroll', tick, 'ScrollはInt32 Tick・-10〜10の有限速度を指定してください。');
    if (scrollTicks.has(event.tick as number)) add('duplicate-tick', tick, 'ScrollのTickが重複しています。');
    scrollTicks.add(event.tick as number);
    if (Object.hasOwn(event,'endTick') && (!isInt32(event.endTick) || (event.endTick !== 0 && event.endTick <= Number(event.tick))))
      add('scroll-end', tick, 'Scroll終了Tickは0、または開始Tickより後にしてください。');
    if (Object.hasOwn(event,'easing') && (!(Number(event.endTick) > Number(event.tick)) || !['linear','inQuad','outQuad'].includes(event.easing as string)))
      add('easing', tick, 'easingはフェーズにのみlinear / inQuad / outQuadを指定できます。');
  }
  const scrolls = (c.scrolls || []).filter(p=>isObject(p)&&isInt32(p.tick)).slice().sort((a,b)=>a.tick-b.tick);
  for (let i=1;i<scrolls.length;i++) if ((scrolls[i-1]?.endTick || 0) > scrolls[i]?.tick)
    add('scroll-overlap', scrolls[i].tick, 'Scrollフェーズへ後続イベントが食い込んでいます。');
  const ids = new Set<number>(), heads = new Set<string>();
  for (const n of c.notes) {
    const tick = isObject(n) && isInt32(n.tick) ? n.tick : null;
    if (!isObject(n)) { add('note', tick, 'ノーツはオブジェクトで指定してください。'); continue; }
    const extra = n.type === 'hold' ? ['endTick'] : n.type === 'swap' ? ['pair'] : [];
    fields(n, ['id','tick','lane','type',...extra], [], 'ノーツ', tick);
    if (!['tap','trace','hold','swap'].includes(n.type as string)) add('note-type', tick, 'Tap / Trace / Hold / Swapのみ使用できます。', n.id as number);
    if (!isInt32(n.id) || !isInt32(n.tick) || !isInt32(n.lane) || n.lane >= 6) add('note-value', tick, 'ノーツID・Tick・レーンが不正です。');
    if (n.type === 'hold' && (!isInt32(n.endTick) || n.endTick <= Number(n.tick))) add('hold-end', tick, 'Hold終端は始点より後にしてください。',n.id as number);
    if (n.type === 'swap' && (typeof n.pair !== 'string' || !n.pair.trim())) add('swap-pair', tick, 'Swapには空でないpairが必要です。',n.id as number);
    if (ids.has(n.id as number)) add('duplicate-id', tick, 'ノーツIDが重複しています。',n.id as number);
    ids.add(n.id as number);
    const key = String(n.tick) + ':' + String(n.lane);
    if (heads.has(key)) add('duplicate-head', tick, '同一レーン・Tickに複数のノーツ始点があります。',n.id as number);
    heads.add(key);
  }
  if (issues.some(i=>i.severity==='error')) return issues;
  const holds = c.notes.filter(n=>n.type==='hold').sort((a,b)=>a.tick-b.tick||a.id-b.id);
  for (const h of holds) for (const n of c.notes) {
    if (n.id !== h.id && n.lane === h.lane && n.tick > h.tick && n.tick <= h.endTick!)
      add('hold-overlap', n.tick, 'Hold継続区間に別のノーツがあります。',n.id);
  }
  const line = swapTimeline(c.notes); issues.push(...line.issues);
  for (const event of line.history.slice(1)) for (const pair of event.lanes) for (const h of holds)
    if (pair.includes(h.lane) && h.tick <= event.tick && event.tick <= h.endTick!)
      add('hold-exchange', event.tick, '継続中のHoldのレーンは交換できません。',h.id);
  if (issues.some(i=>i.severity==='error')) return issues;
  try {
    const timeline = new ChartTimeline(c.bpms,c.scrolls);
    for (const n of c.notes) {
      const start = timeline.toSeconds(n.tick), end = timeline.toSeconds(n.type==='hold'?n.endTick!:n.tick);
      if (![start,end,timeline.toVisualTime(start),timeline.toVisualTime(end)].every(Number.isFinite)) add('numeric-overflow',n.tick,'時刻または視覚距離が有限数ではありません。',n.id);
      if (end + .1 > c.durationSeconds) add('note-duration',n.tick,'ノーツ終端には0.1秒の判定余裕が必要です。',n.id);
    }
    if (!Number.isFinite(timeline.toVisualTime(c.durationSeconds))) add('numeric-overflow',null,'譜面終端の視覚距離が有限数ではありません。');
    const warned = new Set<string>();
    for (const n of c.notes) for (const tick of n.type==='hold'?[n.tick,n.endTick!]:[n.tick]) {
      if (timeline.segments.some(s=>s.from===0&&s.to===0&&s.startTick<=tick&&tick<s.endTick)) {
        const key = n.id + ':' + tick;
        if (!warned.has(key)) { warned.add(key); add('stop-congregation',tick,'停止区間内のノーツは判定線に集結して判定時刻を待ちます。',n.id,'warning'); }
      }
      if (positive(options.snapTicks) && Math.abs((tick-gridOffsetTicks(c)) / options.snapTicks - Math.round((tick-gridOffsetTicks(c)) / options.snapTicks)) > 1e-9)
        add('off-grid',tick,'スナップから外れたノーツがあります。',n.id,'warning');
    }
  } catch (error) { add('timeline',null,error instanceof Error?error.message:String(error)); }
  if (options.audioDurationSeconds !== undefined && (!positive(options.audioDurationSeconds)
    || c.durationSeconds + (c.audioOffsetMs || 0)/1000 > options.audioDurationSeconds + .01))
    add('audio-duration',null,'音源長が譜面長と一致しません。');
  return issues;
}
export function assertValidChart(value: unknown): asserts value is Chart {
  const errors = validateChart(value).filter(i=>i.severity==='error');
  if (errors.length) throw new ChartError(errors);
}
