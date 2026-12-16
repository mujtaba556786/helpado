import type { Trend } from '../types';

// How a trend is shown. "—" whenever there is no baseline; colour only when
// the server says the change is good or bad (cancellations/reports invert).
export type Tone = 'good' | 'bad' | 'neutral';

export function trendLabel(tr: { pct: number | null; direction: string } | null | undefined): string {
  if (!tr || tr.pct === null || tr.pct === undefined) return '—';
  if (tr.pct === 0) return '±0%';
  return `${tr.pct > 0 ? '+' : '−'}${Math.abs(tr.pct).toFixed(1)}%`;
}

export function pointsLabel(tr: { points: number | null } | null | undefined, unit: string): string {
  if (!tr || tr.points === null || tr.points === undefined) return '—';
  if (tr.points === 0) return `±0 ${unit}`;
  return `${tr.points > 0 ? '+' : '−'}${Math.abs(tr.points).toFixed(1)} ${unit}`;
}

export function trendTone(tr: { good: boolean | null } | null | undefined): Tone {
  if (!tr || tr.good === null || tr.good === undefined) return 'neutral';
  return tr.good ? 'good' : 'bad';
}

export const TONE_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  bad: 'bg-red-50 text-red-800 ring-red-200',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
};

// "4.8 · 23 reviews", or "—" when there are none.
export function ratingLabel(avg: number | null, count: number, reviews: (n: number) => string): { value: string; sub: string | null } {
  if (avg === null || !count) return { value: '—', sub: null };
  return { value: avg.toFixed(1), sub: reviews(count) };
}

export function pctLabel(v: number | null): string {
  return v === null || v === undefined ? '—' : `${v.toFixed(1)}%`;
}

// The include-test toggle is remembered per browser.
export const INCLUDE_TEST_KEY = 'helpado_admin_include_test';
export const PERIOD_KEY = 'helpado_admin_period';

export function readIncludeTest(storage: Pick<Storage, 'getItem'> | null = safeStorage()): boolean {
  try { return storage?.getItem(INCLUDE_TEST_KEY) === '1'; } catch { return false; }
}
export function writeIncludeTest(v: boolean, storage: Pick<Storage, 'setItem'> | null = safeStorage()) {
  try { storage?.setItem(INCLUDE_TEST_KEY, v ? '1' : '0'); } catch { /* private mode */ }
}
export function readPeriod(storage: Pick<Storage, 'getItem'> | null = safeStorage()): 7 | 30 {
  try { return storage?.getItem(PERIOD_KEY) === '30' ? 30 : 7; } catch { return 7; }
}
export function writePeriod(p: 7 | 30, storage: Pick<Storage, 'setItem'> | null = safeStorage()) {
  try { storage?.setItem(PERIOD_KEY, String(p)); } catch { /* ignore */ }
}
function safeStorage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
}

export type { Trend };
