import type { Pool, PoolClient } from 'pg';
import { computeMetrics, ENGINE_VERSION, type EngineInput, type MetricRow } from './compute';
import { upsertMetricDefinitions } from './definitions';
import { applyRuleOverride } from './overrides';
import { evaluateRules, type RuleDef, type RuleOutput } from './rules';

type Db = Pool | PoolClient;

const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));
const iso = (value: unknown) => {
  if (value instanceof Date) {
    // pg повертає date як локальну північ — беремо локальні компоненти
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
};

export function todayIso() {
  return iso(new Date());
}

/** Завантажує все, що потрібно рушію для одного атлета. */
export async function loadEngineInput(db: Db, athleteId: string, asOf = todayIso()): Promise<EngineInput> {
  const [sets, sessions, muscles, patterns, readiness, planned, mesocycles, baselines] = await Promise.all([
    db.query(
      `select session_id, local_date, week_start, exercise_key, family_key, canonical_exercise_key,
              supports_e1rm, set_id, set_index, planned_set_id, set_role, is_working, reps,
              system_load_kg, rpe, est_rir, is_hard_set, volume_load_kg, e1rm_epley, e1rm_rir_adjusted
         from v_set_facts
        where athlete_id = $1
        order by local_date, session_id, set_index`,
      [athleteId],
    ),
    db.query(
      `select s.id, s.local_date, s.duration_min, s.session_rpe, s.planned_session_id,
              (s.local_date - ((extract(isodow from s.local_date)::int - coalesce(st.week_starts_on, 1) + 7) % 7))::date
                as week_start
         from training_sessions s
         left join athlete_settings st on st.athlete_id = s.athlete_id
        where s.athlete_id = $1 and s.deleted_at is null and s.status <> 'abandoned'`,
      [athleteId],
    ),
    db.query(`select exercise_key, muscle_key as key, coeff from exercise_muscle_map`),
    db.query(`select exercise_key, pattern_key as key, coeff from exercise_pattern_map`),
    db.query(
      `select local_date, sleep_quality, energy, soreness, stress, motivation
         from readiness_checkins
        where athlete_id = $1 and deleted_at is null`,
      [athleteId],
    ),
    db.query(
      `select ps.id as planned_set_id, pe.planned_session_id, mc.start_date as week_start,
              m.id as mesocycle_id, ps.target_rpe
         from planned_sets ps
         join planned_exercises pe on pe.id = ps.planned_exercise_id
         join planned_sessions pss on pss.id = pe.planned_session_id
         join microcycles mc on mc.id = pss.microcycle_id
         join mesocycles m on m.id = mc.mesocycle_id
        where m.athlete_id = $1 and m.deleted_at is null and ps.set_role <> 'warmup'`,
      [athleteId],
    ),
    db.query(
      `select id, start_date, planned_weeks from mesocycles
        where athlete_id = $1 and deleted_at is null`,
      [athleteId],
    ),
    // База сили переводиться в "системну" вагу так само, як підходи у v_set_facts
    db.query(
      `select b.exercise_key, b.measured_on,
              case e.load_model
                when 'bodyweight_plus_external' then coalesce(a.bodyweight_kg, 0) * coalesce(e.bodyweight_coeff, 1) + b.load_kg
                when 'assisted_bodyweight' then greatest(0, coalesce(a.bodyweight_kg, 0) * coalesce(e.bodyweight_coeff, 1) - b.load_kg)
                when 'external_per_side' then case when e.laterality = 'bilateral' then b.load_kg * 2 else b.load_kg end
                else b.load_kg
              end * case when b.reps = 1 then 1 else 1 + b.reps / 30.0 end as e1rm_system_kg
         from strength_baselines b
         join exercises e on e.key = b.exercise_key
         join athletes a on a.id = b.athlete_id
        where b.athlete_id = $1`,
      [athleteId],
    ),
  ]);

  return {
    athleteId,
    asOf,
    sets: sets.rows.map((r) => ({
      sessionId: r.session_id,
      localDate: iso(r.local_date),
      weekStart: iso(r.week_start),
      exerciseKey: r.exercise_key,
      familyKey: r.family_key,
      canonicalKey: r.canonical_exercise_key,
      supportsE1rm: r.supports_e1rm,
      setId: r.set_id,
      setIndex: r.set_index,
      plannedSetId: r.planned_set_id,
      setRole: r.set_role,
      isWorking: r.is_working,
      reps: r.reps,
      systemLoadKg: Number(r.system_load_kg ?? 0),
      rpe: num(r.rpe),
      estRir: num(r.est_rir),
      isHardSet: r.is_hard_set,
      volumeLoadKg: Number(r.volume_load_kg ?? 0),
      e1rmEpley: num(r.e1rm_epley),
      e1rmRirAdjusted: num(r.e1rm_rir_adjusted),
    })),
    sessions: sessions.rows.map((r) => ({
      id: r.id,
      localDate: iso(r.local_date),
      weekStart: iso(r.week_start),
      durationMin: num(r.duration_min),
      sessionRpe: num(r.session_rpe),
      plannedSessionId: r.planned_session_id,
    })),
    muscleMap: muscles.rows.map((r) => ({ exerciseKey: r.exercise_key, key: r.key, coeff: Number(r.coeff) })),
    patternMap: patterns.rows.map((r) => ({ exerciseKey: r.exercise_key, key: r.key, coeff: Number(r.coeff) })),
    readiness: readiness.rows.map((r) => ({
      localDate: iso(r.local_date),
      values: [r.sleep_quality, r.energy, r.soreness, r.stress, r.motivation].map(num),
    })),
    plannedSets: planned.rows.map((r) => ({
      plannedSetId: r.planned_set_id,
      plannedSessionId: r.planned_session_id,
      microcycleWeekStart: iso(r.week_start),
      mesocycleId: r.mesocycle_id,
      targetRpe: num(r.target_rpe),
    })),
    mesocycles: mesocycles.rows.map((r) => ({ id: r.id, startDate: iso(r.start_date), weeks: r.planned_weeks })),
    baselines: baselines.rows.map((r) => ({
      exerciseKey: r.exercise_key,
      measuredOn: iso(r.measured_on),
      e1rmSystemKg: Number(r.e1rm_system_kg),
    })),
  };
}

async function persist(client: PoolClient, athleteId: string, rows: MetricRow[]) {
  await client.query('delete from metric_values where athlete_id = $1', [athleteId]);
  const chunk = 5000;
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    await client.query(
      `insert into metric_values
         (athlete_id, period_type, period_key, period_start, scope_type, scope_key, metric_key, value, engine_version)
       select $1, t.period_type, t.period_key, t.period_start::date, t.scope_type, t.scope_key, t.metric_key, t.value, $2
         from unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::numeric[])
           as t(period_type, period_key, period_start, scope_type, scope_key, metric_key, value)`,
      [
        athleteId,
        ENGINE_VERSION,
        part.map((r) => r.periodType),
        part.map((r) => r.periodKey),
        part.map((r) => r.periodStart),
        part.map((r) => r.scopeType),
        part.map((r) => r.scopeKey),
        part.map((r) => r.metricKey),
        part.map((r) => r.value),
      ],
    );
  }
}

const MAIN_LIFT_FAMILIES = ['back_squat', 'bench_press', 'deadlift'];

/** Правило з БД у формі рушія (без перевизначень атлета). */
export function ruleFromRow(r: Record<string, unknown>): RuleDef {
  return {
    id: r.id as string,
    category: r.category as RuleDef['category'],
    titleUk: r.title_uk as string,
    basis: r.basis as string,
    severity: r.severity as RuleDef['severity'],
    baseConfidence: r.base_confidence as string,
    condition: r.condition_json as RuleDef['condition'],
    actions: r.action_json as RuleDef['actions'],
    priority: r.priority as number,
    conflictResolution: r.conflict_resolution as string,
    cooldownHours: r.cooldown_hours as number,
    repeatPolicy: r.repeat_policy as string,
  };
}

/**
 * Довідники для рушія правил: правила з перевизначеннями атлета (увімкнення і params),
 * основні рухи, назви, deload-тижні, відхилені тренером попередження.
 */
async function loadRuleContext(db: Db, athleteId: string) {
  const [rules, lifts, names, deloads, dismissed] = await Promise.all([
    db.query(
      `select r.id, r.category, r.title_uk, r.basis, r.severity, r.base_confidence, r.condition_json,
              r.action_json, r.priority, r.conflict_resolution, r.cooldown_hours, r.repeat_policy,
              o.params as override_params
         from rules r
         left join athlete_rule_overrides o on o.rule_id = r.id and o.athlete_id = $1
        where coalesce(o.enabled, r.enabled)`,
      [athleteId],
    ),
    db.query<{ key: string }>(
      `select key from exercises where key = canonical_exercise_key and supports_e1rm and family_key = any($1)`,
      [MAIN_LIFT_FAMILIES],
    ),
    db.query<{ key: string; name_uk: string }>(`select key, name_uk from exercises`),
    db.query(
      `select mc.start_date from microcycles mc
         join mesocycles m on m.id = mc.mesocycle_id
        where m.athlete_id = $1 and m.deleted_at is null and mc.is_deload`,
      [athleteId],
    ),
    db.query<{ event_id: string }>(
      `select event_id from event_decisions
        where athlete_id = $1 and event_kind = 'warning' and decision = 'dismissed'`,
      [athleteId],
    ),
  ]);
  const overrideIssues: Record<string, string[]> = {};
  const effectiveRules = rules.rows.map((r) => {
    const base = ruleFromRow(r);
    if (!r.override_params) return base;
    const { rule, issues } = applyRuleOverride(base, r.override_params);
    if (issues.length) overrideIssues[base.id] = issues;
    return rule;
  });
  return {
    rules: effectiveRules,
    overrideIssues,
    dismissedWarningIds: dismissed.rows.map((r) => r.event_id),
    mainLifts: lifts.rows.map((r) => r.key),
    exerciseNames: Object.fromEntries(names.rows.map((r) => [r.key, r.name_uk])),
    plannedDeloadWeeks: deloads.rows.map((r) => iso(r.start_date)),
  };
}

async function persistRuleOutput(client: PoolClient, athleteId: string, out: RuleOutput) {
  await client.query('delete from warning_events where athlete_id = $1', [athleteId]);
  await client.query('delete from recommendation_events where athlete_id = $1', [athleteId]);
  await client.query('delete from program_states where athlete_id = $1', [athleteId]);
  for (const w of out.warnings) {
    await client.query(
      `insert into warning_events (
         id, athlete_id, rule_id, title_uk, severity, confidence, basis, entity_label_uk,
         trigger_summary_uk, recommended_action_uk, metric_snapshot, status, created_at,
         opened_on, resolved_on, last_seen_on, warning_code, entity_keys, engine_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$13::date,$14,$15,$16,$17,$18)`,
      [
        w.id, athleteId, w.ruleId, w.titleUk, w.severity, w.confidence, w.basis, w.entityLabelUk,
        w.triggerSummaryUk, w.recommendedActionUk, JSON.stringify(w.metricSnapshot), w.status,
        w.openedOn, w.resolvedOn, w.lastSeenOn, w.code, w.entityKeys, ENGINE_VERSION,
      ],
    );
  }
  for (const r of out.recommendations) {
    await client.query(
      `insert into recommendation_events (
         id, athlete_id, rule_id, title_uk, priority, confidence, basis, scope, action_summary_uk,
         predicted_impact_uk, status, created_at, opened_on, resolved_on, last_seen_on,
         recommendation_code, actions, engine_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::date,$12::date,$13,$14,$15,$16,$17)`,
      [
        r.id, athleteId, r.ruleId, r.titleUk, r.priority, r.confidence, r.basis, r.scope, r.actionSummaryUk,
        r.predictedImpactUk, r.status, r.openedOn, r.resolvedOn, r.lastSeenOn, r.code,
        JSON.stringify(r.actions), ENGINE_VERSION,
      ],
    );
  }
  for (const s of out.states) {
    await client.query(
      `insert into program_states
         (athlete_id, week_start, evaluated_on, state, source, rule_id, reason_uk, fired_rules, engine_version)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [athleteId, s.weekStart, s.evaluatedOn, s.state, s.source, s.ruleId, s.reasonUk, s.firedRules, ENGINE_VERSION],
    );
  }
}

export interface RecomputeResult {
  athleteId: string;
  rows: number;
  warnings: number;
  openWarnings: number;
  state: string | null;
  unknownMetrics: string[];
  /** Перевизначення правил, які не вдалося застосувати (rule_id -> проблеми). */
  overrideIssues: Record<string, string[]>;
  ms: number;
}

// Перерахунки одного атлета виконуються строго по черзі: інакше перерахунок, що
// стартував до рішення тренера, міг би закомітитись пізніше й перезаписати свіжий.
const queues = new Map<string, Promise<unknown>>();

/** Повний перерахунок атлета: факти -> metric_values -> правила (атомарно, по черзі). */
export function recomputeAthlete(pool: Pool, athleteId: string, asOf = todayIso()): Promise<RecomputeResult> {
  const previous = queues.get(athleteId) ?? Promise.resolve();
  const job = previous.catch(() => undefined).then(() => recomputeAthleteNow(pool, athleteId, asOf));
  const tail = job.catch(() => undefined);
  queues.set(athleteId, tail);
  void tail.then(() => {
    if (queues.get(athleteId) === tail) queues.delete(athleteId);
  });
  return job;
}

async function recomputeAthleteNow(pool: Pool, athleteId: string, asOf: string): Promise<RecomputeResult> {
  const started = Date.now();
  const [input, ruleContext] = await Promise.all([
    loadEngineInput(pool, athleteId, asOf),
    loadRuleContext(pool, athleteId),
  ]);
  const { rows, driftExposures } = computeMetrics(input);
  const { overrideIssues, ...ruleInput } = ruleContext;
  const ruleOutput = evaluateRules({ asOf, rows, driftExposures, ...ruleInput });

  const client = await pool.connect();
  try {
    await client.query('begin');
    await upsertMetricDefinitions(client);
    await persist(client, athleteId, rows);
    await persistRuleOutput(client, athleteId, ruleOutput);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
  return {
    athleteId,
    rows: rows.length,
    warnings: ruleOutput.warnings.length,
    openWarnings: ruleOutput.warnings.filter((w) => w.status === 'open').length,
    state: ruleOutput.states.at(-1)?.state ?? null,
    unknownMetrics: ruleOutput.unknownMetrics,
    overrideIssues,
    ms: Date.now() - started,
  };
}

export async function recomputeAll(pool: Pool, asOf = todayIso()) {
  const { rows } = await pool.query<{ id: string }>('select id from athletes order by id');
  const results: RecomputeResult[] = [];
  for (const row of rows) results.push(await recomputeAthlete(pool, row.id, asOf));
  return results;
}

/**
 * Відкладений перерахунок після запису з телефона: серія PUT-ів за кілька секунд
 * дає один перерахунок. Помилки лише логуються — запис підходу важливіший за аналітику.
 */
export function createRecomputeScheduler(pool: Pool, log: (msg: string, err?: unknown) => void, delayMs = 3000) {
  const timers = new Map<string, NodeJS.Timeout>();

  const run = async (athleteId: string) => {
    timers.delete(athleteId);
    await recomputeAthlete(pool, athleteId)
      .then((r) => {
        log(`metrics recomputed for ${r.athleteId}: ${r.rows} rows, state ${r.state}, ${r.openWarnings} open warnings, ${r.ms} ms`);
        for (const [ruleId, issues] of Object.entries(r.overrideIssues)) {
          log(`rule override for ${r.athleteId}/${ruleId} ignored: ${issues.join('; ')}`);
        }
      })
      .catch((err) => log(`metrics recompute failed for ${athleteId}`, err));
  };

  return {
    schedule(athleteId: string) {
      const existing = timers.get(athleteId);
      if (existing) clearTimeout(existing);
      timers.set(athleteId, setTimeout(() => void run(athleteId), delayMs));
    },
  };
}
