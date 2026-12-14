import type { HistoryEntry, LocalExercise } from '../../log/types';

const numberFormat = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });

export const fmt = (value: number) => numberFormat.format(value);

export function parseNumber(raw: string): number | null {
  const normalized = raw.replace(',', '.').replace(/[^\d.]/g, '');
  if (normalized === '' || normalized === '.') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d));
}

export function fmtDuration(totalSec: number) {
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** Згрупувати однакові підряд підходи: "4 × 5 · 72,5 кг". */
function groupRuns<T>(items: T[], keyOf: (item: T) => string) {
  const runs: { item: T; count: number }[] = [];
  for (const item of items) {
    const last = runs.at(-1);
    if (last && keyOf(last.item) === keyOf(item)) last.count += 1;
    else runs.push({ item, count: 1 });
  }
  return runs;
}

export function summarizeHistory(entry: HistoryEntry | null) {
  if (!entry || entry.sets.length === 0) return null;
  const work = entry.sets.filter((set) => set.role !== 'warmup');
  const runs = groupRuns(work, (set) => `${set.load}|${set.reps}`);
  const body = runs
    .map(({ item, count }) => `${count > 1 ? `${count}×` : ''}${item.reps} · ${fmt(item.load)} кг`)
    .join('  ·  ');
  return `${fmtDate(entry.date)}: ${body}`;
}

export function summarizePlan(exercise: LocalExercise) {
  const targets = exercise.sets.filter((set) => set.target);
  if (targets.length === 0) return null;
  const runs = groupRuns(targets, (set) =>
    [set.setRole === 'top' ? 'top' : 'w', set.target?.repsMax, set.target?.loadKg, set.target?.rpe, set.target?.rir].join('|'),
  );
  return runs
    .map(({ item, count }) => {
      const t = item.target!;
      const reps = t.repsMin && t.repsMax && t.repsMin !== t.repsMax ? `${t.repsMin}–${t.repsMax}` : `${t.repsMax ?? t.repsMin ?? '?'}`;
      const effort = t.rpe !== null ? `RPE ${fmt(t.rpe)}` : t.rir !== null ? `RIR ${fmt(t.rir)}` : '';
      const load = t.loadKg !== null ? `${fmt(t.loadKg)} кг` : t.percent1rm !== null ? `${fmt(t.percent1rm)}%` : '';
      const prefix = item.setRole === 'top' ? 'топ ' : '';
      return `${prefix}${count}×${reps}${load ? ` · ${load}` : ''}${effort ? ` · ${effort}` : ''}`;
    })
    .join('  |  ');
}

export const roleLabel: Record<string, string> = {
  warmup: 'розминка',
  top: 'топ',
  backoff: 'бекоф',
  working: '',
  amrap: 'AMRAP',
  drop: 'дроп',
  cluster: 'кластер',
};
