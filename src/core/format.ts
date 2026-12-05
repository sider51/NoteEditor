import { cloneJson, ChartError, isObject, positive, type Chart } from './types';
import { readJson, integerTokenIssues } from './json';
import { assertValidChart, validateChart } from './validation';
import { ChartTimeline } from './math';
import { swapTimeline, slotsBefore } from './rules';
export function parseChart(text: string): Chart {
  let source;
  try { source = readJson(text); }
  catch (e) { throw new ChartError([{ severity:'error',type:'json',tick:null,message:e instanceof Error?e.message:String(e) }]); }
  const spelling = integerTokenIssues(source);
  if (spelling.length) throw new ChartError(spelling.map(path=>({ severity:'error' as const,type:'integer-token',tick:null,message:'整数フィールドのJSON表記が不正です: '+path })));
  assertValidChart(source.value);
  return cloneJson(source.value);
}
export function serializeChart(chart: Chart): string {
  assertValidChart(chart);
  const data = cloneJson(chart);
  data.bpms.sort((a,b)=>a.tick-b.tick);
  data.scrolls?.sort((a,b)=>a.tick-b.tick);
  data.notes.sort((a,b)=>a.tick-b.tick||a.id-b.id);
  return JSON.stringify(data,null,2) + '\n';
}
export function readLevel(chart: Chart): number | null {
  if (chart.level !== undefined) return chart.level;
  const ext = chart.extensions;
  if (isObject(ext?.legacyAdaptation) && positive(ext.legacyAdaptation.originalLevel)) return ext.legacyAdaptation.originalLevel;
  return null;
}
export function compileChart(chart: Chart) {
  assertValidChart(chart);
  const timeline = new ChartTimeline(chart.bpms,chart.scrolls), exchanges = swapTimeline(chart.notes);
  const ticks = new Set(exchanges.history.slice(1).map(e=>e.tick));
  const notes = chart.notes.slice().sort((a,b)=>a.tick-b.tick||a.id-b.id).map(note=>{
    const time = timeline.toSeconds(note.tick), endTime = timeline.toSeconds(note.type==='hold'?note.endTick!:note.tick);
    return { ...note, time, endTime, visualTime:timeline.toVisualTime(time), visualEndTime:timeline.toVisualTime(endTime),
      targetSlot:slotsBefore(exchanges,note.tick).indexOf(note.lane), lockSlot:ticks.has(note.tick) };
  });
  return { timeline, notes, exchanges:exchanges.history.slice(1), warnings:validateChart(chart).filter(i=>i.severity==='warning') };
}
