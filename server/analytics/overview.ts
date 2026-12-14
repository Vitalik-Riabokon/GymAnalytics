import type { Pool } from 'pg';

/**
 * Модель сторінки "Огляд", зібрана з metric_values (результат рушія метрик).
 * Форма відповіді збігається з тією, що очікує фронтенд.
 * Попередження, рекомендації і стан програми — результат рушія правил (rules.ts).
 */

const FOCUS_LIFTS: Record<string, string> = {
  back_squat: 'Присідання',
  bench_press: 'Жим лежачи',
  deadlift: 'Станова тяга',
  weighted_pull_up: 'Підтягування з вагою',
};

const MUSCLE_GROUP_KEYS = ['chest', 'back', 'legs', 'shoulders', 'arms'] as const;
const ZONE_KEYS = ['z1', 'z2', 'z3', 'z4', 'z5'] as const;

const iso = (value: unknown) => {
  if (value instanceof Date) {
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
};
const shortLabel = (isoDate: string) => `${isoDate.slice(8, 10)}.${isoDate.slice(5, 7)}`;
const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const readinessScore = (composite: number) => Math.round(((composite - 1) / 4) * 100);

interface MetricRow {
  period_type: string;
  period_key: string;
  period_start: unknown;
  scope_type: string;
  scope_key: string;
  metric_key: string;
  value: string | null;
}

export async function buildOverview(
  pool: Pool,
  athleteId: string,
  options: { window: number; focusLift: string },
) {
  const [metricsResult, canonicalResult, exerciseNames, warningResult, recommendationResult, stateResult] = await Promise.all([
    pool.query<MetricRow>(
      `select period_type, period_key, period_start, scope_type, scope_key, metric_key, value
         from metric_values
        where athlete_id = $1 and period_type in ('week', 'day', 'session')
        order by period_start`,
      [athleteId],
    ),
    pool.query<{ family_key: string; key: string }>(
      `select family_key, key from exercises where key = canonical_exercise_key and family_key = any($1)`,
      [Object.keys(FOCUS_LIFTS)],
    ),
    pool.query<{ key: string; name_uk: string }>(`select key, name_uk from exercises`),
    pool.query(
      `select w.id, w.rule_id, w.title_uk, w.severity, w.confidence, w.basis, w.entity_label_uk,
              w.trigger_summary_uk, w.recommended_action_uk, w.metric_snapshot, w.opened_on, d.decision
         from warning_events w
         left join event_decisions d
           on d.athlete_id = w.athlete_id and d.event_kind = 'warning' and d.event_id = w.id
        where w.athlete_id = $1 and w.status = 'open'
        order by (d.decision = 'dismissed') nulls first,
                 case w.severity when 'critical' then 4 when 'high' then 3 when 'warning' then 2 else 1 end desc,
                 w.opened_on desc nulls last`,
      [athleteId],
    ),
    pool.query(
      `select r.id, r.title_uk, r.priority, r.confidence, r.basis, r.scope, r.action_summary_uk,
              r.predicted_impact_uk, d.decision
         from recommendation_events r
         left join event_decisions d
           on d.athlete_id = r.athlete_id and d.event_kind = 'recommendation' and d.event_id = r.id
        where r.athlete_id = $1 and r.status = 'open'
        order by (d.decision = 'dismissed') nulls first, r.priority desc`,
      [athleteId],
    ),
    pool.query<{ week_start: unknown; state: string; source: string; reason_uk: string }>(
      `select week_start, state, source, reason_uk from program_states
        where athlete_id = $1 order by week_start`,
      [athleteId],
    ),
  ]);

  // Індекс: period_type|period_key|scope_type|scope_key|metric -> value
  const index = new Map<string, number>();
  const weekKeys = new Set<string>();
  const dayKeys = new Set<string>();
  const driftRows: Array<{ date: string; exercise: string; value: number }> = [];
  for (const row of metricsResult.rows) {
    if (row.value === null) continue;
    const value = Number(row.value);
    index.set(`${row.period_type}|${row.period_key}|${row.scope_type}|${row.scope_key}|${row.metric_key}`, value);
    if (row.period_type === 'week') weekKeys.add(row.period_key);
    if (row.period_type === 'day' && row.metric_key === 'readiness_composite') dayKeys.add(row.period_key);
    if (row.period_type === 'session' && row.metric_key === 'same_load_rpe_drift') {
      driftRows.push({ date: iso(row.period_start), exercise: row.scope_key, value });
    }
  }
  const week = (key: string, metric: string, scopeType = 'total', scopeKey = '') =>
    index.get(`week|${key}|${scopeType}|${scopeKey}|${metric}`);
  const day = (key: string, metric: string) => index.get(`day|${key}|total||${metric}`);

  const weeks = [...weekKeys].sort().slice(-options.window);
  const latestWeek = weeks.at(-1) ?? '';
  const previousWeek = weeks.at(-2);
  const weeklyLabels = weeks.map(shortLabel);
  const series = (metric: string, scopeType = 'total', scopeKey = '') =>
    weeks.map((w) => round(week(w, metric, scopeType, scopeKey) ?? 0));

  // e1RM: канонічна вправа кожної родини. Тижні без надійної оцінки (deload, RIR > 3)
  // переносять попереднє значення, щоб лінія не "провалювалась" на легкому тижні.
  const canonicalByFamily = new Map(canonicalResult.rows.map((r) => [r.family_key, r.key]));
  const e1rmSeries = Object.entries(FOCUS_LIFTS)
    .filter(([family]) => options.focusLift === 'all' || options.focusLift === family)
    .map(([family, label]) => {
      const exerciseKey = canonicalByFamily.get(family) ?? family;
      let last: number | null = null;
      const raw = weeks.map((w) => {
        const value = week(w, 'e1rm_rir_adjusted', 'exercise', exerciseKey);
        if (value !== undefined) last = value;
        return last;
      });
      const first = raw.find((v) => v !== null) ?? 0;
      return { key: label, values: raw.map((v) => round(v ?? first)) };
    })
    .filter((s) => s.values.some((v) => v > 0));

  // Readiness: щоденний бал 0..100 і z-оцінка останнього дня
  const days = [...dayKeys].sort().slice(-options.window * 7);
  const readinessSeries = days.map((d) => readinessScore(day(d, 'readiness_composite')!));
  const lastDay = days.at(-1);
  const lastZ = lastDay ? day(lastDay, 'readiness_z') : undefined;

  // Стан програми — з рушія правил (останній оцінений тиждень)
  const stateByWeek = new Map(stateResult.rows.map((r) => [iso(r.week_start), r]));
  const currentState = stateResult.rows.at(-1);
  const programState = currentState?.state ?? 'BUILD';
  const stateRank: Record<string, number> = { BUILD: 0, PIVOT: 1, HOLD: 2, DELOAD: 3 };

  const hardSets = series('hard_sets');
  const latestHard = week(latestWeek, 'hard_sets') ?? 0;
  const previousHard = previousWeek ? week(previousWeek, 'hard_sets') : undefined;
  const compliance = week(latestWeek, 'plan_compliance');
  const complianceSeries = weeks.map((w) => Math.round((week(w, 'plan_compliance') ?? 0) * 100));
  const lowComplianceWeeks = complianceSeries.filter((v) => v > 0 && v < 85).length;

  const exerciseName = new Map(exerciseNames.rows.map((r) => [r.key, r.name_uk]));
  const driftWindowStart = weeks[0] ?? '';
  const sameLoadDrift = driftRows
    .filter((r) => r.date >= driftWindowStart)
    .slice(-Math.max(8, options.window * 2))
    .map((r) => ({
      week: shortLabel(r.date),
      label: exerciseName.get(r.exercise) ?? r.exercise,
      value: round(r.value, 2),
    }));

  return {
    cards: [
      {
        label: 'Стан програми',
        value: programState,
        delta: currentState?.reason_uk ?? 'Ще немає оцінених тижнів',
        status:
          programState === 'DELOAD'
            ? currentState?.source === 'plan' ? 'neutral' : 'critical'
            : programState === 'HOLD' || programState === 'PIVOT' ? 'warning' : 'positive',
        // 0 = BUILD … 3 = DELOAD по тижнях вікна
        sparkline: weeks.map((w) => stateRank[stateByWeek.get(w)?.state ?? 'BUILD'] ?? 0),
      },
      {
        label: 'Тижневі hard sets',
        value: `${latestHard}`,
        delta:
          previousHard === undefined
            ? `Тиждень від ${shortLabel(latestWeek)}`
            : `${latestHard - previousHard >= 0 ? '+' : ''}${latestHard - previousHard} до попереднього тижня`,
        status: 'neutral',
        sparkline: hardSets,
      },
      {
        label: 'Готовність',
        value: readinessSeries.length ? `${readinessSeries.at(-1)}/100` : '—',
        delta: lastZ === undefined ? 'Мало даних для z-оцінки' : `${lastZ.toFixed(1)} z-оцінка`,
        status: lastZ !== undefined && lastZ <= -1 ? 'warning' : 'neutral',
        sparkline: readinessSeries,
      },
      {
        label: 'Adherence',
        value: compliance === undefined ? '—' : `${Math.round(compliance * 100)}%`,
        delta:
          compliance === undefined
            ? 'Немає плану на цей тиждень'
            : lowComplianceWeeks > 0
              ? `${lowComplianceWeeks} тижн. нижче 85% у вікні`
              : 'План виконується без пропусків',
        status: compliance === undefined ? 'neutral' : compliance >= 0.85 ? 'positive' : 'warning',
        sparkline: complianceSeries,
      },
    ],
    weeklyLabels,
    e1rmSeries,
    volumeSeries: series('volume_load').map((v) => Math.round(v)),
    srpeSeries: series('srpe_load').map((v) => Math.round(v)),
    monotonySeries: weeks.map((w) => round(week(w, 'monotony') ?? 0, 2)),
    strainSeries: series('strain').map((v) => Math.round(v)),
    muscleSets: weeks.map((w, i) => {
      const entry: Record<string, string | number> = { week: weeklyLabels[i] };
      for (const group of MUSCLE_GROUP_KEYS) {
        entry[group] = round(week(w, 'fractional_hard_sets', 'muscle', `group:${group}`) ?? 0);
      }
      return entry as { week: string } & Record<(typeof MUSCLE_GROUP_KEYS)[number], number>;
    }),
    intensityHeatmap: weeks.map((w, i) => {
      const entry: Record<string, string | number> = { week: weeklyLabels[i] };
      for (const zone of ZONE_KEYS) entry[zone] = week(w, 'intensity_zone_sets', 'total', zone) ?? 0;
      return entry as { week: string } & Record<(typeof ZONE_KEYS)[number], number>;
    }),
    readinessSeries,
    sameLoadDrift,
    movementBalance: {
      pushPullRatio: round(week(latestWeek, 'push_pull_ratio') ?? 0, 2),
      squatHingeRatio: round(week(latestWeek, 'squat_hinge_ratio') ?? 0, 2),
      upperLowerRatio: round(week(latestWeek, 'upper_lower_ratio') ?? 0, 2),
      specificityShare: round(week(latestWeek, 'specificity_share') ?? 0, 3),
    },
    warnings: warningResult.rows.map((row) => ({
      id: row.id,
      ruleId: row.rule_id,
      openedOn: row.opened_on ? iso(row.opened_on) : null,
      title: row.title_uk,
      severity: row.severity,
      confidence: row.confidence,
      basis: row.basis,
      entityLabel: row.entity_label_uk,
      triggerSummary: row.trigger_summary_uk,
      recommendedAction: row.recommended_action_uk,
      metrics: row.metric_snapshot,
      decision: row.decision ?? null,
    })),
    recommendations: recommendationResult.rows.map((row) => ({
      id: row.id,
      title: row.title_uk,
      priority: row.priority,
      confidence: row.confidence,
      basis: row.basis,
      scope: row.scope,
      actionSummary: row.action_summary_uk,
      predictedImpact: row.predicted_impact_uk,
      decision: row.decision ?? null,
    })),
    source: { engine: 'metric_values', latestWeek, weeks: weeks.length },
  };
}
