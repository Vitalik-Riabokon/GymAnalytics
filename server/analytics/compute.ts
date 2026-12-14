/**
 * Чисті обчислення метрик (без БД). Вхід — сирі факти, вихід — рядки для metric_values.
 * Усі формули описані в definitions.ts; тут лише реалізація.
 */

export const ENGINE_VERSION = 'engine-v1';

// ---------------------------------------------------------------------------
// Вхідні дані
// ---------------------------------------------------------------------------

export interface SetFact {
  sessionId: string;
  localDate: string; // YYYY-MM-DD
  weekStart: string; // YYYY-MM-DD
  exerciseKey: string;
  familyKey: string;
  canonicalKey: string;
  supportsE1rm: boolean;
  setId: string;
  setIndex: number;
  plannedSetId: string | null;
  setRole: string;
  isWorking: boolean;
  reps: number;
  systemLoadKg: number;
  rpe: number | null;
  estRir: number | null;
  isHardSet: boolean | null;
  volumeLoadKg: number;
  e1rmEpley: number | null;
  e1rmRirAdjusted: number | null;
}

export interface SessionFact {
  id: string;
  localDate: string;
  weekStart: string;
  durationMin: number | null;
  sessionRpe: number | null;
  plannedSessionId: string | null;
}

export interface CreditMap {
  exerciseKey: string;
  key: string; // muscle або pattern
  coeff: number;
}

export interface ReadinessFact {
  localDate: string;
  values: Array<number | null>; // sleep, energy, soreness, stress, motivation (1..5, 5 = добре)
}

export interface PlannedSetFact {
  plannedSetId: string;
  plannedSessionId: string;
  microcycleWeekStart: string;
  mesocycleId: string;
  targetRpe: number | null;
}

export interface MesocycleFact {
  id: string;
  startDate: string;
  weeks: number;
}

export interface BaselineFact {
  exerciseKey: string;
  measuredOn: string;
  e1rmSystemKg: number;
}

export interface EngineInput {
  athleteId: string;
  asOf: string; // "сьогодні" (не рахуємо майбутні дні як нулі)
  sets: SetFact[];
  sessions: SessionFact[];
  muscleMap: CreditMap[];
  patternMap: CreditMap[];
  readiness: ReadinessFact[];
  plannedSets: PlannedSetFact[];
  mesocycles: MesocycleFact[];
  baselines: BaselineFact[];
}

export interface MetricRow {
  periodType: 'session' | 'day' | 'week' | 'mesocycle';
  periodKey: string;
  periodStart: string;
  scopeType: 'total' | 'exercise' | 'family' | 'muscle' | 'pattern';
  scopeKey: string;
  metricKey: string;
  value: number;
}

/** Вузли для деталізації графіків, які не лягають у metric_values (напр. точки дрейфу). */
export interface DriftExposure {
  sessionId: string;
  localDate: string;
  weekStart: string;
  exerciseKey: string;
  drift: number;
  comparedSets: number;
}

export interface EngineOutput {
  rows: MetricRow[];
  driftExposures: DriftExposure[];
}

// ---------------------------------------------------------------------------
// Константи моделі
// ---------------------------------------------------------------------------

const REFERENCE_WINDOW_DAYS = 42; // e1RM-база для %1RM
const DRIFT_WINDOW_DAYS = 56;
const READINESS_BASELINE_DAYS = 28;
const READINESS_MIN_POINTS = 7;
const ACWR_ACUTE_DAYS = 7;
const ACWR_CHRONIC_DAYS = 28;
const ACWR_MIN_HISTORY_DAYS = 21;
const SLOPE_WINDOW_DAYS = 28;

export const MUSCLE_GROUPS: Record<string, string[]> = {
  chest: ['chest'],
  back: ['lats', 'upper_back', 'erectors'],
  legs: ['quads', 'glutes', 'hamstrings', 'adductors'],
  shoulders: ['front_delts', 'rear_delts'],
  arms: ['triceps', 'biceps', 'forearms'],
};

const PUSH_PATTERNS = ['horizontal_press', 'vertical_press'];
const PULL_PATTERNS = ['horizontal_pull', 'vertical_pull'];
const SQUAT_PATTERNS = ['squat_knee_dominant', 'lunge_split_squat'];
const HINGE_PATTERNS = ['hinge_hip_dominant'];
const UPPER_PATTERNS = [...PUSH_PATTERNS, ...PULL_PATTERNS, 'elbow_extension'];
const LOWER_PATTERNS = [...SQUAT_PATTERNS, ...HINGE_PATTERNS];
const COMPETITION_FAMILIES = ['back_squat', 'bench_press', 'deadlift'];

// Межі зон узгоджені з теплокартою на "Огляді"
const ZONES: Array<{ key: string; min: number; max: number }> = [
  { key: 'z1', min: 0, max: 60 },
  { key: 'z2', min: 60, max: 70 },
  { key: 'z3', min: 70, max: 80 },
  { key: 'z4', min: 80, max: 85 },
  { key: 'z5', min: 85, max: Infinity },
];

// ---------------------------------------------------------------------------
// Утиліти
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

export function dayNumber(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function isoFromDayNumber(day: number) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

const sum = (values: number[]) => values.reduce((acc, value) => acc + value, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : NaN);

function sd(values: number[], sample: boolean) {
  if (values.length < 2) return NaN;
  const m = mean(values);
  const denom = sample ? values.length - 1 : values.length;
  return Math.sqrt(sum(values.map((v) => (v - m) ** 2)) / denom);
}

function groupBy<T>(items: T[], keyOf: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/** Зусилля підходу як RPE (з RIR, якщо RPE не вказано). */
function effortRpe(set: SetFact) {
  if (set.rpe !== null) return set.rpe;
  if (set.estRir !== null) return 10 - set.estRir;
  return null;
}

/** Найкращий e1RM підходу для трендів і бази: з RIR, якщо є, інакше Epley по факту. */
function setStrength(set: SetFact) {
  return set.e1rmRirAdjusted ?? null;
}

function linearSlope(points: Array<{ x: number; y: number }>) {
  const mx = mean(points.map((p) => p.x));
  const my = mean(points.map((p) => p.y));
  const num = sum(points.map((p) => (p.x - mx) * (p.y - my)));
  const den = sum(points.map((p) => (p.x - mx) ** 2));
  return den === 0 ? NaN : num / den;
}

// ---------------------------------------------------------------------------
// Рушій
// ---------------------------------------------------------------------------

export function computeMetrics(input: EngineInput): EngineOutput {
  const rows: MetricRow[] = [];
  const push = (row: Omit<MetricRow, 'value'>, value: number | null | undefined) => {
    if (value === null || value === undefined || !Number.isFinite(value)) return;
    rows.push({ ...row, value: Math.round(value * 1000) / 1000 });
  };

  const asOfDay = dayNumber(input.asOf);
  const sets = input.sets.filter((set) => dayNumber(set.localDate) <= asOfDay);
  const working = sets.filter((set) => set.isWorking);
  const sessionById = new Map(input.sessions.map((s) => [s.id, s]));

  // --- 1. e1RM-база "станом на дату" для кожної вправи -----------------------
  // Найкращий e1RM вправи в кожній сесії
  const sessionBestByExercise = new Map<string, Array<{ day: number; sessionId: string; e1rm: number }>>();
  for (const [key, list] of groupBy(working, (s) => `${s.exerciseKey}|${s.sessionId}`)) {
    const [exerciseKey, sessionId] = key.split('|');
    const best = Math.max(...list.map((s) => setStrength(s) ?? -Infinity));
    if (!Number.isFinite(best)) continue;
    const arr = sessionBestByExercise.get(exerciseKey) ?? [];
    arr.push({ day: dayNumber(list[0].localDate), sessionId, e1rm: best });
    sessionBestByExercise.set(exerciseKey, arr);
  }
  for (const arr of sessionBestByExercise.values()) arr.sort((a, b) => a.day - b.day);

  const baselinesByExercise = groupBy(input.baselines, (b) => b.exerciseKey);

  /** e1RM, відносно якого рахується %1RM підходу в день `day`. */
  const referenceCache = new Map<string, number | null>();
  function referenceE1rm(exerciseKey: string, sessionId: string, day: number): number | null {
    const cacheKey = `${exerciseKey}|${sessionId}`;
    if (referenceCache.has(cacheKey)) return referenceCache.get(cacheKey)!;

    const history = sessionBestByExercise.get(exerciseKey) ?? [];
    const prior = history.filter((h) => h.day < day && h.day >= day - REFERENCE_WINDOW_DAYS);
    let ref: number | null = prior.length ? Math.max(...prior.map((h) => h.e1rm)) : null;

    if (ref === null) {
      const baseline = (baselinesByExercise.get(exerciseKey) ?? [])
        .filter((b) => dayNumber(b.measuredOn) <= day)
        .sort((a, b) => dayNumber(b.measuredOn) - dayNumber(a.measuredOn))[0];
      ref = baseline?.e1rmSystemKg ?? null;
    }
    if (ref === null) {
      // Перша поява вправи: відносно себе самої (краще, ніж нічого; позначено в описі)
      ref = history.find((h) => h.sessionId === sessionId)?.e1rm ?? null;
    }
    referenceCache.set(cacheKey, ref);
    return ref;
  }

  const relativeIntensity = new Map<string, number>(); // setId -> %
  for (const set of working) {
    if (!set.supportsE1rm || set.reps < 1 || set.systemLoadKg <= 0) continue;
    const ref = referenceE1rm(set.exerciseKey, set.sessionId, dayNumber(set.localDate));
    if (ref && ref > 0) relativeIntensity.set(set.setId, (set.systemLoadKg / ref) * 100);
  }

  const avgIntensity = (list: SetFact[]) => {
    const withIntensity = list.filter((s) => relativeIntensity.has(s.setId));
    const reps = sum(withIntensity.map((s) => s.reps));
    return reps > 0 ? sum(withIntensity.map((s) => relativeIntensity.get(s.setId)! * s.reps)) / reps : null;
  };

  const countHard = (list: SetFact[]) => list.filter((s) => s.isHardSet === true).length;

  // --- 2. Дрейф RPE при тій самій вазі --------------------------------------
  const driftExposures: DriftExposure[] = [];
  const workingByExercise = groupBy(
    working.filter((s) => effortRpe(s) !== null),
    (s) => s.exerciseKey,
  );
  for (const [exerciseKey, list] of workingByExercise) {
    for (const [sessionId, sessionSets] of groupBy(list, (s) => s.sessionId)) {
      const day = dayNumber(sessionSets[0].localDate);
      const deltas: number[] = [];
      for (const set of sessionSets) {
        const previous = list.filter(
          (p) =>
            p.sessionId !== sessionId &&
            dayNumber(p.localDate) < day &&
            dayNumber(p.localDate) >= day - DRIFT_WINDOW_DAYS &&
            p.reps === set.reps &&
            Math.abs(p.systemLoadKg - set.systemLoadKg) < 0.01,
        );
        if (previous.length === 0) continue;
        deltas.push(effortRpe(set)! - mean(previous.map((p) => effortRpe(p)!)));
      }
      if (deltas.length > 0) {
        driftExposures.push({
          sessionId,
          localDate: sessionSets[0].localDate,
          weekStart: sessionSets[0].weekStart,
          exerciseKey,
          drift: mean(deltas),
          comparedSets: deltas.length,
        });
      }
    }
  }
  driftExposures.sort((a, b) => a.localDate.localeCompare(b.localDate));

  // --- 3. План: заплановані підходи ------------------------------------------
  const plannedById = new Map(input.plannedSets.map((p) => [p.plannedSetId, p]));
  const completedPlannedIds = new Set(sets.filter((s) => s.plannedSetId).map((s) => s.plannedSetId!));

  // --- 4. Рівень сесії ---------------------------------------------------------
  for (const [sessionId, sessionSets] of groupBy(sets, (s) => s.sessionId)) {
    const session = sessionById.get(sessionId);
    if (!session) continue;
    const base = { periodType: 'session' as const, periodKey: sessionId, periodStart: session.localDate };
    const work = sessionSets.filter((s) => s.isWorking);
    const volume = sum(work.map((s) => s.volumeLoadKg));

    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'volume_load' }, volume);
    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'working_sets' }, work.length);
    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'hard_sets' }, countHard(work));
    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'avg_relative_intensity' }, avgIntensity(work));
    if (session.durationMin) {
      push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'density' }, volume / session.durationMin);
      if (session.sessionRpe !== null) {
        push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'srpe_load' }, session.sessionRpe * session.durationMin);
      }
    }

    if (session.plannedSessionId) {
      const planned = input.plannedSets.filter((p) => p.plannedSessionId === session.plannedSessionId);
      if (planned.length > 0) {
        const done = planned.filter((p) => completedPlannedIds.has(p.plannedSetId)).length;
        push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'plan_compliance' }, done / planned.length);
      }
    }
    const rpeDeltas = work
      .map((s) => {
        const target = s.plannedSetId ? plannedById.get(s.plannedSetId)?.targetRpe : null;
        const actual = effortRpe(s);
        return target !== null && target !== undefined && actual !== null ? actual - target : null;
      })
      .filter((v): v is number => v !== null);
    if (rpeDeltas.length) push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'plan_rpe_delta' }, mean(rpeDeltas));

    for (const [exerciseKey, exSets] of groupBy(work, (s) => s.exerciseKey)) {
      const ex = { ...base, scopeType: 'exercise' as const, scopeKey: exerciseKey };
      push({ ...ex, metricKey: 'volume_load' }, sum(exSets.map((s) => s.volumeLoadKg)));
      push({ ...ex, metricKey: 'working_sets' }, exSets.length);
      push({ ...ex, metricKey: 'hard_sets' }, countHard(exSets));
      push({ ...ex, metricKey: 'avg_relative_intensity' }, avgIntensity(exSets));
      const epley = exSets.map((s) => s.e1rmEpley).filter((v): v is number => v !== null);
      if (epley.length) push({ ...ex, metricKey: 'e1rm_best' }, Math.max(...epley));
      const adjusted = exSets.map((s) => s.e1rmRirAdjusted).filter((v): v is number => v !== null);
      if (adjusted.length) push({ ...ex, metricKey: 'e1rm_rir_adjusted' }, Math.max(...adjusted));
      const drift = driftExposures.find((d) => d.sessionId === sessionId && d.exerciseKey === exerciseKey);
      if (drift) push({ ...ex, metricKey: 'same_load_rpe_drift' }, drift.drift);

      // Топ-сет проти плану: підхід з роллю top, інакше найважчий запланований
      const withTarget = exSets.filter((s) => {
        const target = s.plannedSetId ? plannedById.get(s.plannedSetId)?.targetRpe : null;
        return target !== null && target !== undefined && effortRpe(s) !== null;
      });
      const top =
        withTarget.find((s) => s.setRole === 'top') ??
        [...withTarget].sort((a, b) => b.systemLoadKg - a.systemLoadKg)[0];
      if (top) {
        push({ ...ex, metricKey: 'top_set_rpe_delta' }, effortRpe(top)! - plannedById.get(top.plannedSetId!)!.targetRpe!);
      }
    }
  }

  // --- 5. Рівень дня: sRPE, readiness, ACWR -----------------------------------
  const dailyLoad = new Map<number, number>();
  for (const session of input.sessions) {
    const day = dayNumber(session.localDate);
    if (day > asOfDay || session.sessionRpe === null || !session.durationMin) continue;
    dailyLoad.set(day, (dailyLoad.get(day) ?? 0) + session.sessionRpe * session.durationMin);
  }
  for (const [day, load] of dailyLoad) {
    const iso = isoFromDayNumber(day);
    push({ periodType: 'day', periodKey: iso, periodStart: iso, scopeType: 'total', scopeKey: '', metricKey: 'srpe_load' }, load);
  }

  const readinessByDay = new Map<number, number>();
  for (const r of input.readiness) {
    const values = r.values.filter((v): v is number => v !== null);
    if (values.length === 0 || dayNumber(r.localDate) > asOfDay) continue;
    readinessByDay.set(dayNumber(r.localDate), mean(values));
  }
  for (const [day, composite] of [...readinessByDay].sort((a, b) => a[0] - b[0])) {
    const iso = isoFromDayNumber(day);
    const base = { periodType: 'day' as const, periodKey: iso, periodStart: iso, scopeType: 'total' as const, scopeKey: '' };
    push({ ...base, metricKey: 'readiness_composite' }, composite);
    const prior = [...readinessByDay]
      .filter(([d]) => d < day && d >= day - READINESS_BASELINE_DAYS)
      .map(([, v]) => v);
    if (prior.length >= READINESS_MIN_POINTS) {
      const deviation = sd(prior, true);
      if (deviation > 0) push({ ...base, metricKey: 'readiness_z' }, (composite - mean(prior)) / deviation);
    }
  }

  const acwrByDay = new Map<number, number>();
  if (dailyLoad.size > 0) {
    const firstDay = Math.min(...dailyLoad.keys());
    const lastDay = Math.min(asOfDay, Math.max(...dailyLoad.keys()) + 6);
    const la = 2 / (ACWR_ACUTE_DAYS + 1);
    const lc = 2 / (ACWR_CHRONIC_DAYS + 1);
    let acute = 0;
    let chronic = 0;
    for (let day = firstDay; day <= lastDay; day += 1) {
      const load = dailyLoad.get(day) ?? 0;
      acute = load * la + (1 - la) * acute;
      chronic = load * lc + (1 - lc) * chronic;
      if (day - firstDay >= ACWR_MIN_HISTORY_DAYS && chronic > 0) {
        const ratio = acute / chronic;
        acwrByDay.set(day, ratio);
        const iso = isoFromDayNumber(day);
        push({ periodType: 'day', periodKey: iso, periodStart: iso, scopeType: 'total', scopeKey: '', metricKey: 'acwr_ewma' }, ratio);
      }
    }
  }

  // --- 6. Рівень тижня ----------------------------------------------------------
  const muscleByExercise = groupBy(input.muscleMap, (m) => m.exerciseKey);
  const patternByExercise = groupBy(input.patternMap, (p) => p.exerciseKey);
  const weekStarts = [...new Set([...input.sessions.map((s) => s.weekStart)])]
    .filter((w) => dayNumber(w) <= asOfDay)
    .sort();

  for (const weekStart of weekStarts) {
    const w0 = dayNumber(weekStart);
    const lastDay = Math.min(w0 + 6, asOfDay);
    const base = { periodType: 'week' as const, periodKey: weekStart, periodStart: weekStart };
    const total = { ...base, scopeType: 'total' as const, scopeKey: '' };
    const weekSets = working.filter((s) => s.weekStart === weekStart);
    const weekSessions = input.sessions.filter((s) => s.weekStart === weekStart);
    const volume = sum(weekSets.map((s) => s.volumeLoadKg));

    push({ ...total, metricKey: 'volume_load' }, volume);
    push({ ...total, metricKey: 'working_sets' }, weekSets.length);
    push({ ...total, metricKey: 'hard_sets' }, countHard(weekSets));
    push({ ...total, metricKey: 'avg_relative_intensity' }, avgIntensity(weekSets));

    // sRPE, monotony, strain — по днях тижня, що вже минули (майбутні дні не "нулі")
    const days: number[] = [];
    for (let d = w0; d <= lastDay; d += 1) days.push(dailyLoad.get(d) ?? 0);
    const weekLoad = sum(days);
    if (weekSessions.some((s) => s.sessionRpe !== null)) {
      push({ ...total, metricKey: 'srpe_load' }, weekLoad);
      if (days.length >= 4) {
        const deviation = sd(days, false);
        if (deviation > 0) {
          const monotony = mean(days) / deviation;
          push({ ...total, metricKey: 'monotony' }, monotony);
          push({ ...total, metricKey: 'strain' }, weekLoad * monotony);
        }
      }
    }

    const densities = weekSessions
      .filter((s) => s.durationMin)
      .map((s) => sum(weekSets.filter((x) => x.sessionId === s.id).map((x) => x.volumeLoadKg)) / s.durationMin!);
    if (densities.length) push({ ...total, metricKey: 'density' }, mean(densities));

    const readinessDays = [...readinessByDay].filter(([d]) => d >= w0 && d <= lastDay).map(([, v]) => v);
    if (readinessDays.length) push({ ...total, metricKey: 'readiness_composite' }, mean(readinessDays));

    const acwrDays = [...acwrByDay].filter(([d]) => d >= w0 && d <= lastDay).sort((a, b) => a[0] - b[0]);
    if (acwrDays.length) push({ ...total, metricKey: 'acwr_ewma' }, acwrDays.at(-1)![1]);

    const plannedThisWeek = input.plannedSets.filter((p) => p.microcycleWeekStart === weekStart);
    if (plannedThisWeek.length) {
      const done = plannedThisWeek.filter((p) => completedPlannedIds.has(p.plannedSetId)).length;
      push({ ...total, metricKey: 'plan_compliance' }, done / plannedThisWeek.length);
    }

    // Зони інтенсивності
    for (const zone of ZONES) {
      const count = weekSets.filter((s) => {
        const pct = relativeIntensity.get(s.setId);
        return pct !== undefined && pct >= zone.min && pct < zone.max;
      }).length;
      push({ ...total, scopeKey: zone.key, metricKey: 'intensity_zone_sets' }, count);
    }

    push(
      { ...total, metricKey: 'same_load_drift_count' },
      driftExposures.filter((d) => d.weekStart === weekStart && d.drift >= 1).length,
    );

    // Дробові підходи: м'язи, групи м'язів, патерни
    const muscleSets = new Map<string, { sets: number; hard: number }>();
    const groupSets = new Map<string, { sets: number; hard: number }>();
    const patternSets = new Map<string, number>();
    const add = (map: Map<string, { sets: number; hard: number }>, key: string, coeff: number, hard: boolean) => {
      const entry = map.get(key) ?? { sets: 0, hard: 0 };
      entry.sets += coeff;
      if (hard) entry.hard += coeff;
      map.set(key, entry);
    };
    for (const set of weekSets) {
      const muscles = muscleByExercise.get(set.exerciseKey) ?? [];
      for (const m of muscles) add(muscleSets, m.key, m.coeff, set.isHardSet === true);
      for (const [group, members] of Object.entries(MUSCLE_GROUPS)) {
        const coeff = Math.max(0, ...muscles.filter((m) => members.includes(m.key)).map((m) => m.coeff));
        if (coeff > 0) add(groupSets, group, coeff, set.isHardSet === true);
      }
      for (const p of patternByExercise.get(set.exerciseKey) ?? []) {
        patternSets.set(p.key, (patternSets.get(p.key) ?? 0) + p.coeff);
      }
    }
    for (const [muscle, v] of muscleSets) {
      push({ ...base, scopeType: 'muscle', scopeKey: muscle, metricKey: 'fractional_sets' }, v.sets);
      push({ ...base, scopeType: 'muscle', scopeKey: muscle, metricKey: 'fractional_hard_sets' }, v.hard);
    }
    for (const [group, v] of groupSets) {
      push({ ...base, scopeType: 'muscle', scopeKey: `group:${group}`, metricKey: 'fractional_sets' }, v.sets);
      push({ ...base, scopeType: 'muscle', scopeKey: `group:${group}`, metricKey: 'fractional_hard_sets' }, v.hard);
    }
    for (const [pattern, value] of patternSets) {
      push({ ...base, scopeType: 'pattern', scopeKey: pattern, metricKey: 'fractional_sets' }, value);
    }
    const p = (keys: string[]) => sum(keys.map((k) => patternSets.get(k) ?? 0));
    if (p(PUSH_PATTERNS) > 0) push({ ...total, metricKey: 'push_pull_ratio' }, p(PULL_PATTERNS) / p(PUSH_PATTERNS));
    if (p(HINGE_PATTERNS) > 0) push({ ...total, metricKey: 'squat_hinge_ratio' }, p(SQUAT_PATTERNS) / p(HINGE_PATTERNS));
    if (p(LOWER_PATTERNS) > 0) push({ ...total, metricKey: 'upper_lower_ratio' }, p(UPPER_PATTERNS) / p(LOWER_PATTERNS));
    if (weekSets.length) {
      const specific = weekSets.filter(
        (s) => COMPETITION_FAMILIES.includes(s.familyKey) && s.exerciseKey === s.canonicalKey,
      ).length;
      push({ ...total, metricKey: 'specificity_share' }, specific / weekSets.length);
    }

    // Вправи: тоннаж, e1RM тижня, нахил e1RM за 28 днів станом на кінець тижня
    for (const [exerciseKey, exSets] of groupBy(weekSets, (s) => s.exerciseKey)) {
      const ex = { ...base, scopeType: 'exercise' as const, scopeKey: exerciseKey };
      push({ ...ex, metricKey: 'volume_load' }, sum(exSets.map((s) => s.volumeLoadKg)));
      push({ ...ex, metricKey: 'working_sets' }, exSets.length);
      push({ ...ex, metricKey: 'hard_sets' }, countHard(exSets));
      const adjusted = exSets.map((s) => s.e1rmRirAdjusted).filter((v): v is number => v !== null);
      if (adjusted.length) push({ ...ex, metricKey: 'e1rm_rir_adjusted' }, Math.max(...adjusted));
      const epley = exSets.map((s) => s.e1rmEpley).filter((v): v is number => v !== null);
      if (epley.length) push({ ...ex, metricKey: 'e1rm_best' }, Math.max(...epley));
    }
    for (const [exerciseKey, history] of sessionBestByExercise) {
      const points = history
        .filter((h) => h.day <= lastDay && h.day > lastDay - SLOPE_WINDOW_DAYS)
        .map((h) => ({ x: h.day, y: h.e1rm }));
      if (points.length < 3) continue;
      const span = Math.max(...points.map((pt) => pt.x)) - Math.min(...points.map((pt) => pt.x));
      if (span < 10) continue;
      const slopePerDay = linearSlope(points);
      push(
        { ...base, scopeType: 'exercise', scopeKey: exerciseKey, metricKey: 'e1rm_slope_28d' },
        ((slopePerDay * 7) / mean(points.map((pt) => pt.y))) * 100,
      );
    }
  }

  // --- 7. Рівень мезоциклу -------------------------------------------------------
  for (const meso of input.mesocycles) {
    const start = dayNumber(meso.startDate);
    const end = start + meso.weeks * 7 - 1;
    const inBlock = working.filter((s) => {
      const d = dayNumber(s.localDate);
      return d >= start && d <= end;
    });
    if (inBlock.length === 0) continue;
    const base = { periodType: 'mesocycle' as const, periodKey: meso.id, periodStart: meso.startDate };
    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'volume_load' }, sum(inBlock.map((s) => s.volumeLoadKg)));
    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'working_sets' }, inBlock.length);
    push({ ...base, scopeType: 'total', scopeKey: '', metricKey: 'hard_sets' }, countHard(inBlock));

    const planned = input.plannedSets.filter((p) => p.mesocycleId === meso.id && dayNumber(p.microcycleWeekStart) <= asOfDay);
    if (planned.length) {
      push(
        { ...base, scopeType: 'total', scopeKey: '', metricKey: 'plan_compliance' },
        planned.filter((p) => completedPlannedIds.has(p.plannedSetId)).length / planned.length,
      );
    }

    // Зміна e1RM: найкращий у першому тижні з даними vs найкращий в останньому
    for (const [exerciseKey, history] of sessionBestByExercise) {
      const inside = history.filter((h) => h.day >= start && h.day <= end);
      if (inside.length < 2) continue;
      const firstWeek = inside.filter((h) => h.day < inside[0].day + 7);
      const lastWeek = inside.filter((h) => h.day > inside.at(-1)!.day - 7);
      const first = Math.max(...firstWeek.map((h) => h.e1rm));
      const last = Math.max(...lastWeek.map((h) => h.e1rm));
      if (first > 0 && inside.at(-1)!.day - inside[0].day >= 14) {
        push({ ...base, scopeType: 'exercise', scopeKey: exerciseKey, metricKey: 'e1rm_change_pct' }, ((last - first) / first) * 100);
      }
    }
  }

  return { rows, driftExposures };
}
