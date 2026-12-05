export const FORMAT = 're-inverse-2d' as const;
export const RESOLUTION = 960;
export const LANE_COUNT = 6;
export const INT32_MAX = 2147483647;
export type Easing = 'linear' | 'inQuad' | 'outQuad';
export type NoteKind = 'tap' | 'trace' | 'hold' | 'swap';
export interface Bpm { tick: number; bpm: number }
export interface Scroll { tick: number; speed: number; endTick?: number; easing?: Easing }
export interface Note { id: number; tick: number; lane: number; type: NoteKind; endTick?: number; pair?: string }
export interface Chart {
  format: typeof FORMAT; version: 1 | 2; resolution: 960; laneCount: 6;
  title?: string; level?: number; audioOffsetMs?: number; durationSeconds: number;
  bpms: Bpm[]; scrolls?: Scroll[]; notes: Note[]; extensions?: Record<string, unknown>;
}
export interface Issue {
  severity: 'error' | 'warning'; type: string; tick: number | null; message: string; noteId?: number;
}
export class ChartError extends Error {
  readonly issues: Issue[];
  constructor(issues: Issue[]) {
    super(issues.map(i => i.message).join('\n'));
    this.name = 'ChartError'; this.issues = issues;
  }
}
export const DIFFICULTIES = Object.freeze({
  low: { label: 'LOW', fileName: 'low.json' }, mid: { label: 'MID', fileName: 'mid.json' },
  high: { label: 'HIGH', fileName: 'high.json' }, sp: { label: 'SP', fileName: 'sp.json' },
});
export type Difficulty = keyof typeof DIFFICULTIES;
export const isPackageKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
export const isInt32 = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= INT32_MAX;
export const isObject = (n: unknown): n is Record<string, unknown> => n !== null && typeof n === 'object' && !Array.isArray(n);
export const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
export const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
