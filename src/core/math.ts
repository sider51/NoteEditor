import { RESOLUTION, isInt32, positive, type Bpm, type Scroll, type Easing } from './types';
interface Segment {
  start: number; origin: number; distance: number; from: number; to: number;
  u0: number; u1: number; secondsPerPhase: number; easing?: Easing;
  startTick: number; endTick: number;
}
function valueAt(s: Segment, seconds: number): number {
  const elapsed = seconds - s.origin;
  if (s.from === s.to) return s.distance + elapsed * s.from;
  const u = Math.max(s.u0, Math.min(s.u1, s.u0 + elapsed / s.secondsPerPhase));
  const quadratic = (s.u0 * s.u0 + s.u0 * u + u * u) / 3;
  const average = s.easing === 'inQuad' ? quadratic : s.easing === 'outQuad' ? s.u0 + u - quadratic : (s.u0 + u) * .5;
  return s.distance + elapsed * (s.from + (s.to - s.from) * average);
}
export function scrollEaseIntegral(u: number, easing: Easing = 'linear'): number {
  return easing === 'inQuad' ? u * u * u / 3 : easing === 'outQuad' ? u * u - u * u * u / 3 : u * u / 2;
}
export function timingErrors(bpms: Bpm[], scrolls: Scroll[] = []): string[] {
  const errors: string[] = [];
  if (!Array.isArray(bpms) || !bpms.length || bpms.some(p => !p || !isInt32(p.tick) || !positive(p.bpm))
    || !bpms.some(p => p.tick === 0) || new Set(bpms.map(p => p.tick)).size !== bpms.length)
    errors.push('BPMはTick 0から始まる正の有限数・重複しないInt32 Tickで指定してください。');
  if (!Array.isArray(scrolls) || scrolls.some(p => !p || !isInt32(p.tick) || !Number.isFinite(p.speed) || Math.abs(p.speed) > 10
    || (p.endTick !== undefined && (!isInt32(p.endTick) || (p.endTick !== 0 && p.endTick <= p.tick)))
    || (p.easing !== undefined && (!(p.endTick && p.endTick > p.tick) || !['linear', 'inQuad', 'outQuad'].includes(p.easing))))
    || new Set(scrolls.map(p => p.tick)).size !== scrolls.length) {
    errors.push('ScrollのTick・-10〜10の速度・終了Tick・easingを確認してください。');
  } else {
    const sorted = scrolls.slice().sort((a, b) => a.tick - b.tick);
    for (let i = 1; i < sorted.length; i++) if ((sorted[i - 1].endTick || 0) > sorted[i].tick)
      errors.push('Scrollフェーズと後続イベントが重複しています。');
  }
  return errors;
}
export class ChartTimeline {
  readonly bpms: Bpm[];
  readonly times: number[];
  readonly segments: Segment[] = [];
  readonly preSpeed: number;
  constructor(bpms: Bpm[], scrolls: Scroll[] = []) {
    const errors = timingErrors(bpms, scrolls);
    if (errors.length) throw new RangeError(errors.join('\n'));
    this.bpms = bpms.slice().sort((a, b) => a.tick - b.tick);
    this.times = new Array(this.bpms.length).fill(0);
    for (let i = 1; i < this.times.length; i++) {
      const interval = (this.bpms[i].tick - this.bpms[i - 1].tick) / RESOLUTION * 60 / this.bpms[i - 1].bpm;
      this.times[i] = this.times[i - 1] + interval;
      if (!Number.isFinite(this.times[i]) || this.times[i] <= this.times[i - 1]) throw new RangeError('BPM時刻が有限かつ単調増加になりません。');
    }
    const events = scrolls.slice().sort((a, b) => a.tick - b.tick);
    if (!events.length || events[0].tick !== 0) events.unshift({ tick: 0, speed: 1 });
    this.preSpeed = events[0].endTick ? 1 : events[0].speed;
    let distance = 0, speed = 1;
    for (let i = 0; i < events.length; i++) {
      const event = events[i], next = events[i + 1]?.tick ?? Infinity;
      let constantStart = event.tick;
      if (event.endTick) {
        let start = event.tick;
        const span = event.endTick - event.tick;
        const ends = this.bpms.map(p => p.tick).filter(t => t > start && t < event.endTick!).concat(event.endTick);
        for (const end of ends) {
          const begin = this.toSeconds(start), finish = this.toSeconds(end);
          const bpm = this.bpms[this.bpmIndex(start)].bpm;
          const secondsPerPhase = span / RESOLUTION * 60 / bpm;
          if (!Number.isFinite(finish) || finish <= begin || !positive(secondsPerPhase)) throw new RangeError('Scrollフェーズの時刻変換が不正です。');
          const segment: Segment = { start: begin, origin: begin, distance, from: speed, to: event.speed,
            u0: (start - event.tick) / span, u1: (end - event.tick) / span, secondsPerPhase, easing: event.easing, startTick: start, endTick: end };
          this.segments.push(segment); distance = valueAt(segment, finish);
          if (!Number.isFinite(distance)) throw new RangeError('Scrollの積分値が有限数ではありません。');
          start = end;
        }
        constantStart = event.endTick;
      }
      speed = event.speed;
      if (constantStart < next) {
        const origin = this.toSeconds(constantStart);
        if (!Number.isFinite(origin)) throw new RangeError('Scroll時刻が有限数ではありません。');
        const ticks = [constantStart, ...this.bpms.map(p => p.tick).filter(t => t > constantStart && t < next)];
        ticks.forEach((tick, n) => this.segments.push({ start: this.toSeconds(tick), origin, distance, from: speed, to: speed,
          u0: 0, u1: 1, secondsPerPhase: 1, startTick: tick, endTick: ticks[n + 1] ?? next }));
        if (Number.isFinite(next)) {
          distance = distance + (this.toSeconds(next) - origin) * speed;
          if (!Number.isFinite(distance)) throw new RangeError('Scrollの積分値が有限数ではありません。');
        }
      }
    }
  }
  private bpmIndex(tick: number): number {
    let i = 0; while (i + 1 < this.bpms.length && this.bpms[i + 1].tick <= tick) i++; return i;
  }
  toSeconds(tick: number): number {
    const i = this.bpmIndex(tick);
    return this.times[i] + (tick - this.bpms[i].tick) / RESOLUTION * 60 / this.bpms[i].bpm;
  }
  toTick(seconds: number): number {
    let i = 0; while (i + 1 < this.times.length && this.times[i + 1] <= seconds) i++;
    return this.bpms[i].tick + (seconds - this.times[i]) * (this.bpms[i].bpm / 60) * RESOLUTION;
  }
  toVisualTime(seconds: number): number {
    if (seconds < 0) return seconds * this.preSpeed;
    let lo = 0, hi = this.segments.length;
    while (lo + 1 < hi) { const mid = lo + Math.floor((hi - lo) / 2); if (this.segments[mid].start <= seconds) lo = mid; else hi = mid; }
    return valueAt(this.segments[lo], seconds);
  }
  scrollSpeedAtTick(tick: number, side: 'before'|'after' = 'after'): number {
    if(!Number.isFinite(tick))throw new RangeError('Tickは有限数で指定してください。');
    if(tick<0 || (tick===0 && side==='before'))return this.preSpeed;
    let lo=0,hi=this.segments.length;
    while(lo+1<hi){const mid=lo+Math.floor((hi-lo)/2);if(this.segments[mid].startTick<tick || (side==='after'&&this.segments[mid].startTick===tick))lo=mid;else hi=mid;}
    const s=this.segments[lo];
    if(s.from===s.to)return s.from;
    const u=Math.max(s.u0,Math.min(s.u1,s.u0+(tick-s.startTick)/(s.endTick-s.startTick)*(s.u1-s.u0)));
    const ease=s.easing==='inQuad'?u*u:s.easing==='outQuad'?u*(2-u):u;
    return s.from+(s.to-s.from)*ease;
  }
  visualTimeAtTick(tick: number): number { return this.toVisualTime(this.toSeconds(tick)); }
  audioTimeForTick(tick: number, offsetMs = 0): number { return this.toSeconds(tick) + offsetMs / 1000; }
  tickForAudioTime(seconds: number, offsetMs = 0): number { return this.toTick(seconds - offsetMs / 1000); }
}
export function tickToY(tick: number, extent: number, scale: number, inverted = true): number {
  return (inverted ? extent - tick : tick) * scale;
}
export function yToTick(y: number, extent: number, scale: number, inverted = true): number {
  return inverted ? extent - y / scale : y / scale;
}
export const positiveModulo = (v: number, divisor: number): number => ((v % divisor) + divisor) % divisor;
export function firstBarTick(start: number, numerator: number, denominator: number, resolution: number, gridOffset = 0): number {
  return start + positiveModulo(Number.isInteger(gridOffset) ? gridOffset : 0, numerator) * Math.round(resolution * 4 / denominator);
}

// Tick quantization follows the existing native/legacy conversion convention.
export function roundTick(tick:number):number {return Math.round(tick);}
