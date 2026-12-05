import { type Note, type Issue } from './types';
export interface ExchangeState { tick: number; before: number[]; after: number[]; lanes: [number, number][] }
export interface SwapTimeline { history: ExchangeState[]; issues: Issue[] }
export const normalSlots = (): number[] => [0, 1, 2, 3, 4, 5];
export function swapTimeline(notes: Note[]): SwapTimeline {
  let slots = normalSlots();
  const history: ExchangeState[] = [{ tick: -1, before: slots.slice(), after: slots.slice(), lanes: [] }];
  const issues: Issue[] = [], pairs = new Map<string, Note[]>();
  for (const n of notes.filter(n => n.type === 'swap')) {
    const group = pairs.get(n.pair!) || []; group.push(n); pairs.set(n.pair!, group);
  }
  const events = new Map<number, [number, number][]>();
  for (const [key, group] of pairs) {
    if (!key?.trim() || group.length !== 2 || group[0].tick !== group[1].tick || group[0].lane === group[1].lane) {
      issues.push({ severity: 'error', type: 'swap-pair', tick: group[0]?.tick ?? null, message: 'Swapのpairは同一Tickの異なる2レーンに指定してください。' });
      continue;
    }
    const tick = group[0].tick, list = events.get(tick) || [];
    list.push([group[0].lane, group[1].lane]); events.set(tick, list);
  }
  for (const [tick, lanes] of [...events].sort((a, b) => a[0] - b[0])) {
    const before = slots.slice(), occupied = new Set<number>();
    let conflict = false;
    for (const pair of lanes) for (const lane of pair) {
      if (occupied.has(lane) || !before.includes(lane)) conflict = true;
      occupied.add(lane);
    }
    if (conflict) issues.push({ severity: 'error', type: 'swap-conflict', tick, message: '同一Tickの交換対象が重複しています。' });
    else {
      slots = before.slice();
      for (const [a, b] of lanes) { slots[before.indexOf(a)] = b; slots[before.indexOf(b)] = a; }
    }
    history.push({ tick, before, after: slots.slice(), lanes });
  }
  return { history, issues };
}
export function slotsBefore(line: SwapTimeline, tick: number): number[] {
  let result = line.history[0].after;
  for (const event of line.history) { if (event.tick >= tick) break; result = event.after; }
  return result.slice();
}
export function slotsAfter(line: SwapTimeline, tick: number): number[] {
  let result = line.history[0].after;
  for (const event of line.history) { if (event.tick > tick) break; result = event.after; }
  return result.slice();
}
export function preserveLater(oldNotes: Note[], newNotes: Note[], editTick: number, excludedIds: number[] = []): Note[] {
  const oldLine = swapTimeline(oldNotes), oldById = new Map(oldNotes.map(n => [n.id, n])), next = newNotes.map(n => ({ ...n }));
  if (oldLine.issues.length) throw new Error(oldLine.issues[0].message);
  for (const note of next.filter(n => n.tick > editTick && oldById.has(n.id) && !excludedIds.includes(n.id)).sort((a,b)=>a.tick-b.tick||a.id-b.id)) {
    const original = oldById.get(note.id)!;
    const oldSlot = slotsBefore(oldLine, original.tick).indexOf(original.lane);
    note.lane = slotsBefore(swapTimeline(next), note.tick)[oldSlot];
  }
  const result = swapTimeline(next);
  if (result.issues.length) throw new Error(result.issues[0].message);
  return next;
}
