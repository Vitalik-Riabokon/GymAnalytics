import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';

/**
 * Генерує сирі дані для демо-атлета: план блоку (макро → мезо → мікро → сесія → вправа → підхід)
 * і фактичні тренування з реалістичною поведінкою:
 *   тижні 1–4  — продуктивне накопичення (сила росте),
 *   тижні 5–7  — накопичення втоми (та сама вага стає важчою, readiness падає),
 *   тиждень 8  — розвантаження (deload) і відновлення.
 * Генератор детермінований (фіксований seed PRNG), uuid — випадкові.
 */

const ATHLETE_ID = 'athlete_demo';
const BLOCK_START = '2026-02-02'; // понеділок, збігається з legacy weekly_metrics
const BODYWEIGHT = 88.5;

// ---------------------------------------------------------------------------
// Утиліти
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20260202);
const noise = (amplitude: number) => (rand() * 2 - 1) * amplitude;
const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Повтори до відмови при заданій частці від поточного максимуму (обернений Epley). */
function repsToFailure(fractionOfMax: number) {
  if (fractionOfMax >= 1) {
    return 1;
  }
  return 30 * (1 / fractionOfMax - 1);
}

// ---------------------------------------------------------------------------
// Модель атлета
// ---------------------------------------------------------------------------

interface LiftModel {
  key: string;
  /** "Системний" 1RM на старті (для pull-up — вага тіла + додаткова). */
  baselineSystem1rm: number;
  /** Як перевести системну вагу у load_kg, який вводить користувач. */
  toEntered: (systemLoad: number) => number;
  toSystem: (enteredLoad: number) => number;
}

const external = { toEntered: (x: number) => x, toSystem: (x: number) => x };
const bodyweightPlus = {
  toEntered: (x: number) => Math.max(0, x - BODYWEIGHT),
  toSystem: (x: number) => x + BODYWEIGHT,
};

const lifts: Record<string, LiftModel> = {
  high_bar_back_squat: { key: 'high_bar_back_squat', baselineSystem1rm: 162, ...external },
  conventional_deadlift: { key: 'conventional_deadlift', baselineSystem1rm: 199, ...external },
  barbell_flat_bench_press: { key: 'barbell_flat_bench_press', baselineSystem1rm: 118, ...external },
  close_grip_barbell_bench_press: { key: 'close_grip_barbell_bench_press', baselineSystem1rm: 106, ...external },
  weighted_pull_up: { key: 'weighted_pull_up', baselineSystem1rm: BODYWEIGHT + 48, ...bodyweightPlus },
  // Допоміжні: "максимум" умовний, потрібен лише для моделювання RPE
  bulgarian_split_squat: { key: 'bulgarian_split_squat', baselineSystem1rm: 80, ...external },
  chest_supported_row: { key: 'chest_supported_row', baselineSystem1rm: 105, ...external },
  wide_grip_lat_pulldown: { key: 'wide_grip_lat_pulldown', baselineSystem1rm: 110, ...external },
};

/** Множник "денної" сили відносно базового максимуму, по тижнях блоку. */
const performanceByWeek = [1.0, 1.008, 1.016, 1.024, 1.02, 1.006, 0.99, 1.012];
/** Додаткова втома всередині сесії, що росте в перевантажені тижні (у повторах до відмови). */
const sessionFatigueByWeek = [0, 0, 0.1, 0.2, 0.4, 0.6, 0.8, 0];
/** Базове самопочуття (1..5) по тижнях. */
const readinessBaseByWeek = [4.2, 4.2, 4.1, 4.0, 3.7, 3.4, 3.1, 3.9];

// ---------------------------------------------------------------------------
// Шаблон блоку (гібрид: %1RM для основних + RPE-контроль, RIR для допоміжних)
// ---------------------------------------------------------------------------

interface MainPrescription {
  top?: { reps: number; pct: number };
  work: { sets: number; reps: number; pct: number };
  targetRpe: number;
}

const mainByWeek: MainPrescription[] = [
  { work: { sets: 4, reps: 6, pct: 76 }, targetRpe: 7 },
  { work: { sets: 4, reps: 6, pct: 78 }, targetRpe: 7.5 },
  { work: { sets: 4, reps: 5, pct: 81 }, targetRpe: 8 },
  { work: { sets: 5, reps: 5, pct: 82 }, targetRpe: 8 },
  { top: { reps: 3, pct: 87 }, work: { sets: 4, reps: 5, pct: 80 }, targetRpe: 8 },
  { top: { reps: 3, pct: 89 }, work: { sets: 4, reps: 4, pct: 83 }, targetRpe: 8.5 },
  { top: { reps: 2, pct: 92 }, work: { sets: 3, reps: 3, pct: 85 }, targetRpe: 9 },
  { work: { sets: 3, reps: 5, pct: 68 }, targetRpe: 6 },
];

const weekLabels = [
  'Накопичення 1',
  'Накопичення 2',
  'Накопичення 3',
  'Накопичення 4 (пік обсягу)',
  'Інтенсифікація 1',
  'Інтенсифікація 2',
  'Інтенсифікація 3',
  'Розвантаження',
];

interface AccessoryPrescription {
  exercise: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  startLoad: number; // load_kg як вводить користувач
  stepPerWeek: number;
  targetRir: number;
}

interface DayTemplate {
  dayIndex: number;
  label: string;
  stress: 'low' | 'medium' | 'high';
  main: string[]; // основні вправи з %1RM-прописом
  secondaryMain?: { exercise: string; pctOffset: number; sets: number; reps: number };
  accessories: AccessoryPrescription[];
}

const days: DayTemplate[] = [
  {
    dayIndex: 1,
    label: 'Низ A — присідання',
    stress: 'high',
    main: ['high_bar_back_squat'],
    accessories: [
      { exercise: 'bulgarian_split_squat', sets: 3, repsMin: 8, repsMax: 10, startLoad: 40, stepPerWeek: 1, targetRir: 2 },
    ],
  },
  {
    dayIndex: 2,
    label: 'Верх A — жим лежачи',
    stress: 'medium',
    main: ['barbell_flat_bench_press'],
    accessories: [
      { exercise: 'chest_supported_row', sets: 4, repsMin: 8, repsMax: 12, startLoad: 60, stepPerWeek: 1.5, targetRir: 2 },
      { exercise: 'wide_grip_lat_pulldown', sets: 3, repsMin: 10, repsMax: 12, startLoad: 65, stepPerWeek: 1, targetRir: 2 },
    ],
  },
  {
    dayIndex: 4,
    label: 'Низ B — станова тяга',
    stress: 'high',
    main: ['conventional_deadlift'],
    secondaryMain: { exercise: 'high_bar_back_squat', pctOffset: -10, sets: 3, reps: 5 },
    accessories: [],
  },
  {
    dayIndex: 5,
    label: 'Верх B — вузький жим і підтягування',
    stress: 'medium',
    main: ['close_grip_barbell_bench_press', 'weighted_pull_up'],
    accessories: [
      { exercise: 'chest_supported_row', sets: 3, repsMin: 10, repsMax: 12, startLoad: 55, stepPerWeek: 1.5, targetRir: 2 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Генерація
// ---------------------------------------------------------------------------

interface PlannedSetRow {
  id: string;
  setIndex: number;
  role: 'top' | 'working' | 'backoff';
  repsMin: number;
  repsMax: number;
  pct: number | null;
  rpe: number | null;
  rir: number | null;
  loadEntered: number;
}

interface PlannedExerciseRow {
  id: string;
  exercise: string;
  sequence: number;
  mode: 'hybrid' | 'rir';
  sets: PlannedSetRow[];
}

function buildMainSets(exercise: string, week: number, pctOffset = 0, override?: { sets: number; reps: number }) {
  const lift = lifts[exercise];
  const rx = mainByWeek[week];
  const sets: PlannedSetRow[] = [];
  const toLoad = (pct: number) =>
    roundTo(lift.toEntered((lift.baselineSystem1rm * pct) / 100), 2.5);

  let index = 1;
  if (rx.top && !override) {
    sets.push({
      id: randomUUID(),
      setIndex: index++,
      role: 'top',
      repsMin: rx.top.reps,
      repsMax: rx.top.reps,
      pct: rx.top.pct,
      rpe: Math.min(9.5, rx.targetRpe + 0.5),
      rir: null,
      loadEntered: toLoad(rx.top.pct),
    });
  }

  const work = override ?? rx.work;
  const pct = rx.work.pct + pctOffset;
  for (let i = 0; i < work.sets; i += 1) {
    sets.push({
      id: randomUUID(),
      setIndex: index++,
      role: rx.top && !override ? 'backoff' : 'working',
      repsMin: work.reps,
      repsMax: work.reps,
      pct,
      rpe: rx.targetRpe,
      rir: null,
      loadEntered: toLoad(pct),
    });
  }
  return sets;
}

function buildAccessorySets(acc: AccessoryPrescription, week: number, isDeload: boolean) {
  const load = roundTo(acc.startLoad + acc.stepPerWeek * Math.min(week, 6), 2.5);
  const setCount = isDeload ? Math.max(2, acc.sets - 1) : acc.sets;
  return Array.from({ length: setCount }, (_, i): PlannedSetRow => ({
    id: randomUUID(),
    setIndex: i + 1,
    role: 'working',
    repsMin: acc.repsMin,
    repsMax: acc.repsMax,
    pct: null,
    rpe: null,
    rir: isDeload ? 4 : acc.targetRir,
    loadEntered: isDeload ? roundTo(load * 0.85, 2.5) : load,
  }));
}

interface ActualSet {
  id: string;
  plannedSetId: string;
  setIndex: number;
  role: string;
  loadEntered: number;
  reps: number;
  rpe: number | null;
  rir: number | null;
  failure: boolean;
  restSec: number;
}

function simulateSets(exercise: string, planned: PlannedSetRow[], week: number, logsRpe: boolean) {
  const lift = lifts[exercise];
  const dayMax = lift.baselineSystem1rm * performanceByWeek[week] * (1 + noise(0.012));
  const result: ActualSet[] = [];

  planned.forEach((ps, i) => {
    const systemLoad = lift.toSystem(ps.loadEntered);
    const intraFatigue = i * (0.35 + sessionFatigueByWeek[week]);
    const capacity = repsToFailure(systemLoad / dayMax) - intraFatigue;

    // Для допоміжних: людина робить повтори в діапазоні, поки RIR не впаде до цілі
    let reps = ps.repsMax;
    if (ps.rir !== null) {
      reps = Math.floor(clamp(capacity - ps.rir, ps.repsMin - 1, ps.repsMax));
    } else if (capacity < reps) {
      reps = Math.max(1, Math.floor(capacity)); // не вистачило — недобрав повторів
    }

    const trueRir = Math.max(0, capacity - reps);
    // Суб'єктивна оцінка: шум ±0.5 і округлення до 0.5
    const perceivedRpe = clamp(roundTo(10 - trueRir + noise(0.5), 0.5), 5, 10);
    const failure = trueRir < 0.3;

    result.push({
      id: randomUUID(),
      plannedSetId: ps.id,
      setIndex: ps.setIndex,
      role: ps.role,
      loadEntered: ps.loadEntered,
      reps,
      // Основні вправи логуються через RPE, допоміжні — через RIR (як на практиці)
      rpe: ps.rir === null && logsRpe ? perceivedRpe : null,
      rir: ps.rir !== null ? clamp(Math.round(10 - perceivedRpe), 0, 5) : null,
      failure,
      restSec: Math.round((ps.role === 'top' || ps.pct ? 180 : 90) + noise(30)),
    });
  });

  return result;
}

export async function seedTraining(client: PoolClient) {
  await client.query(
    `insert into athlete_settings (athlete_id) values ($1)
     on conflict (athlete_id) do nothing`,
    [ATHLETE_ID],
  );

  // Якорі сили на старт блоку
  for (const lift of Object.values(lifts)) {
    if (['bulgarian_split_squat', 'chest_supported_row', 'wide_grip_lat_pulldown'].includes(lift.key)) {
      continue;
    }
    await client.query(
      `insert into strength_baselines (athlete_id, exercise_key, measured_on, load_kg, reps, method)
       values ($1, $2, $3, $4, 1, 'rpe_based')`,
      [ATHLETE_ID, lift.key, addDays(BLOCK_START, -3), roundTo(lift.toEntered(lift.baselineSystem1rm), 0.5)],
    );
  }

  const macroId = randomUUID();
  await client.query(
    `insert into macrocycles (id, athlete_id, name, goal, start_date, end_date)
     values ($1, $2, 'Сезон 2026: сила', 'strength', $3, $4)`,
    [macroId, ATHLETE_ID, BLOCK_START, addDays(BLOCK_START, 7 * 24 - 1)],
  );

  const mesoId = randomUUID();
  await client.query(
    `insert into mesocycles (
       id, athlete_id, macrocycle_id, sequence, name, block_type, periodization_model,
       start_date, planned_weeks, goal, status
     ) values ($1, $2, $3, 1, 'Накопичення → інтенсифікація', 'accumulation', 'hybrid', $4, 8,
       'Підняти e1RM присідання/жиму/тяги на 2–3% з контрольованою втомою', 'completed')`,
    [mesoId, ATHLETE_ID, macroId, BLOCK_START],
  );

  let readinessCount = 0;
  let sessionCount = 0;
  let setCount = 0;

  for (let week = 0; week < 8; week += 1) {
    const weekStart = addDays(BLOCK_START, week * 7);
    const isDeload = week === 7;
    const microId = randomUUID();

    await client.query(
      `insert into microcycles (id, mesocycle_id, week_index, start_date, label, focus, is_deload)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        microId,
        mesoId,
        week + 1,
        weekStart,
        weekLabels[week],
        week < 4 ? 'обсяг' : week < 7 ? 'інтенсивність' : 'відновлення',
        isDeload,
      ],
    );

    // Цілі тижня (довгий формат)
    const rx = mainByWeek[week];
    const targets: Array<[string, string, string, number, number | null, number | null]> = [
      ['total', '', 'avg_relative_intensity', rx.work.pct, rx.work.pct - 3, rx.work.pct + 3],
      ['total', '', 'hard_sets', isDeload ? 20 : 34 + week, null, null],
      ['muscle', 'quads', 'fractional_sets', isDeload ? 6 : 10 + Math.min(week, 3), 8, 16],
      ['muscle', 'chest', 'fractional_sets', isDeload ? 4 : 7 + Math.min(week, 2), 6, 12],
      ['muscle', 'lats', 'fractional_sets', isDeload ? 5 : 9 + Math.min(week, 2), 8, 14],
      ['muscle', 'hamstrings', 'fractional_sets', isDeload ? 2 : 4, 3, 8],
    ];
    for (const [scopeType, scopeKey, metricKey, target, min, max] of targets) {
      await client.query(
        `insert into microcycle_targets (microcycle_id, scope_type, scope_key, metric_key, target_value, min_value, max_value)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [microId, scopeType, scopeKey, metricKey, target, min, max],
      );
    }

    // Readiness щодня
    for (let d = 0; d < 7; d += 1) {
      const base = readinessBaseByWeek[week];
      const item = () => clamp(Math.round(base + noise(0.8)), 1, 5);
      await client.query(
        `insert into readiness_checkins (
           athlete_id, local_date, recorded_at, sleep_quality, sleep_hours, energy, soreness,
           stress, motivation, resting_hr, hrv_rmssd_ms, bodyweight_kg
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          ATHLETE_ID,
          addDays(weekStart, d),
          `${addDays(weekStart, d)}T07:30:00+02:00`,
          item(),
          Math.round((6.4 + (base - 3) * 0.8 + noise(0.6)) * 10) / 10,
          item(),
          item(),
          item(),
          item(),
          Math.round(58 - (base - 3) * 4 + noise(3)),
          d % 2 === 0 ? Math.round((62 + (base - 3) * 9 + noise(6)) * 10) / 10 : null,
          Math.round((BODYWEIGHT + noise(0.6)) * 10) / 10,
        ],
      );
      readinessCount += 1;
    }

    for (const day of days) {
      const plannedSessionId = randomUUID();
      await client.query(
        `insert into planned_sessions (id, microcycle_id, day_index, sequence, label, stress_level)
         values ($1, $2, $3, 1, $4, $5)`,
        [plannedSessionId, microId, day.dayIndex, day.label, isDeload ? 'low' : day.stress],
      );

      const plannedExercises: PlannedExerciseRow[] = [];
      let seq = 1;
      for (const exercise of day.main) {
        plannedExercises.push({
          id: randomUUID(),
          exercise,
          sequence: seq++,
          mode: 'hybrid',
          sets: buildMainSets(exercise, week),
        });
      }
      if (day.secondaryMain) {
        const s = day.secondaryMain;
        plannedExercises.push({
          id: randomUUID(),
          exercise: s.exercise,
          sequence: seq++,
          mode: 'hybrid',
          sets: buildMainSets(s.exercise, week, s.pctOffset, {
            sets: isDeload ? 2 : s.sets,
            reps: s.reps,
          }),
        });
      }
      for (const acc of day.accessories) {
        plannedExercises.push({
          id: randomUUID(),
          exercise: acc.exercise,
          sequence: seq++,
          mode: 'rir',
          sets: buildAccessorySets(acc, week, isDeload),
        });
      }

      for (const pe of plannedExercises) {
        await client.query(
          `insert into planned_exercises (id, planned_session_id, exercise_key, sequence, prescription_mode, progression_rule)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            pe.id,
            plannedSessionId,
            pe.exercise,
            pe.sequence,
            pe.mode,
            pe.mode === 'rir'
              ? JSON.stringify({ type: 'double_progression', step_kg: 2.5 })
              : JSON.stringify({ type: 'percent_wave', anchor: 'strength_baseline' }),
          ],
        );
        for (const ps of pe.sets) {
          await client.query(
            `insert into planned_sets (
               id, planned_exercise_id, set_index, set_role, target_reps_min, target_reps_max,
               target_percent_1rm, target_rpe, target_rir, target_load_kg, target_rest_sec
             ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              ps.id,
              pe.id,
              ps.setIndex,
              ps.role,
              ps.repsMin,
              ps.repsMax,
              ps.pct,
              ps.rpe,
              ps.rir,
              ps.loadEntered,
              ps.pct ? 180 : 90,
            ],
          );
        }
      }

      // Факт. Тиждень 6: пропущено "Верх B" (реалістична неповна відповідність плану).
      if (week === 5 && day.dayIndex === 5) {
        continue;
      }

      const localDate = addDays(weekStart, day.dayIndex - 1);
      const sessionId = randomUUID();
      const allSets: ActualSet[][] = plannedExercises.map((pe) =>
        simulateSets(pe.exercise, pe.sets, week, true),
      );
      const workingSets = allSets.flat();
      const avgRpe =
        workingSets.reduce((sum, s) => sum + (s.rpe ?? (s.rir !== null ? 10 - s.rir : 7)), 0) /
        Math.max(1, workingSets.length);
      const durationMin = Math.round(20 + workingSets.length * 3.2 + noise(6));
      const sessionRpe = clamp(roundTo(avgRpe - 0.5 + sessionFatigueByWeek[week] + noise(0.5), 0.5), 3, 10);
      const startHour = 18;

      await client.query(
        `insert into training_sessions (
           id, athlete_id, planned_session_id, local_date, started_at, ended_at, duration_min,
           session_rpe, bodyweight_kg, title, status, source
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'completed', 'seed')`,
        [
          sessionId,
          ATHLETE_ID,
          plannedSessionId,
          localDate,
          `${localDate}T${startHour}:00:00+02:00`,
          new Date(new Date(`${localDate}T${startHour}:00:00+02:00`).getTime() + durationMin * 60000).toISOString(),
          durationMin,
          sessionRpe,
          Math.round((BODYWEIGHT + noise(0.5)) * 10) / 10,
          day.label,
        ],
      );
      sessionCount += 1;

      for (let i = 0; i < plannedExercises.length; i += 1) {
        const pe = plannedExercises[i];
        const sessionExerciseId = randomUUID();
        await client.query(
          `insert into session_exercises (id, session_id, exercise_key, planned_exercise_id, sequence)
           values ($1, $2, $3, $4, $5)`,
          [sessionExerciseId, sessionId, pe.exercise, pe.id, pe.sequence],
        );

        for (const s of allSets[i]) {
          await client.query(
            `insert into training_sets (
               id, session_exercise_id, planned_set_id, set_index, set_role, load_kg, reps,
               rpe, rir, reached_failure, rest_before_sec, completed_at
             ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              s.id,
              sessionExerciseId,
              s.plannedSetId,
              s.setIndex,
              s.role,
              s.loadEntered,
              s.reps,
              s.rpe,
              s.rir,
              s.failure,
              s.setIndex === 1 ? null : s.restSec,
              `${localDate}T${startHour}:30:00+02:00`,
            ],
          );
          setCount += 1;
        }
      }
    }
  }

  return { sessionCount, setCount, readinessCount };
}
