/**
 * Рушій правил (чисті функції, без БД).
 *
 * Правила зберігаються як дані (rules.condition_json / action_json). Тут:
 *  1. імена метрик з DSL ("e1rm_main_lift", "strain_percentile_12w", ...) розв'язуються
 *     через обчислені метрики рушія (metric_values) станом на дату оцінки;
 *  2. дерево умов all / any / not / metric / delta / count обчислюється з доказами
 *     (які саме числа спрацювали — для пояснення користувачу);
 *  3. історія відтворюється тиждень за тижнем з урахуванням cooldown і repeat_policy,
 *     тож видно, коли попередження відкрилось і коли зняте;
 *  4. стан програми (BUILD / HOLD / PIVOT / DELOAD) виводиться з відкритих подій і плану.
 */

import { dayNumber, isoFromDayNumber, type DriftExposure, type MetricRow } from './compute';
import { metricDefinitions } from './definitions';

// ---------------------------------------------------------------------------
// Типи
// ---------------------------------------------------------------------------

export type Op = '<' | '<=' | '>' | '>=' | '=';

export type RuleExpr =
  | { all: RuleExpr[] }
  | { any: RuleExpr[] }
  | { not: RuleExpr }
  | { metric: { metric: string; op: Op; value: number | string | boolean; scope?: string; window?: string } }
  | { delta: { metric: string; compareTo: 'baseline' | 'previous' | 'rolling_mean'; op: Op; value: number; scope?: string; window?: string } }
  | { count: { metric: string; op: Op; value: number; window: string } };

export type RuleAction =
  | { type: 'open_warning'; code: string; status: string }
  | { type: 'set_program_state'; value: ProgramState }
  | { type: 'adjust_volume_pct'; target: string; value: number }
  | { type: 'adjust_intensity_pct'; target: string; value: number }
  | { type: 'adjust_frequency'; target: string; value: number }
  | { type: 'set_failure_cap'; value: number }
  | { type: 'change_rep_zone'; target: string; from: string; to: string }
  | { type: 'pin_recommendation'; code: string; priority: number };

export type ProgramState = 'BUILD' | 'HOLD' | 'PIVOT' | 'DELOAD';
export type Severity = 'info' | 'watch' | 'warning' | 'high' | 'critical';

export interface RuleDef {
  id: string;
  category: 'warning' | 'progression';
  titleUk: string;
  basis: string;
  severity: Severity;
  baseConfidence: string;
  condition: RuleExpr;
  actions: RuleAction[];
  priority: number;
  conflictResolution: string;
  cooldownHours: number;
  repeatPolicy: string;
}

export interface RuleInput {
  asOf: string;
  rows: MetricRow[];
  driftExposures: DriftExposure[];
  /** Канонічні вправи основних рухів (присід / жим / тяга). */
  mainLifts: string[];
  exerciseNames: Record<string, string>;
  /** week_start мікроциклів, запланованих як deload. */
  plannedDeloadWeeks: string[];
  rules: RuleDef[];
  /**
   * Попередження, які тренер відхилив (id подій). Вони лишаються в історії,
   * але не впливають на стан програми і на правила, що читають `*_open`.
   */
  dismissedWarningIds?: string[];
}

export interface Evidence {
  label: string;
  value: string;
  passed: boolean;
}

export interface WarningOut {
  id: string;
  ruleId: string;
  code: string;
  titleUk: string;
  severity: Exclude<Severity, 'info'>;
  confidence: string;
  basis: string;
  entityLabelUk: string;
  entityKeys: string[];
  triggerSummaryUk: string;
  recommendedActionUk: string;
  metricSnapshot: Array<{ label: string; value: string }>;
  status: 'open' | 'resolved';
  openedOn: string;
  resolvedOn: string | null;
  lastSeenOn: string;
}

export interface RecommendationOut {
  id: string;
  ruleId: string;
  code: string;
  titleUk: string;
  priority: number;
  confidence: string;
  basis: string;
  scope: 'next_session' | 'next_week' | 'block';
  actionSummaryUk: string;
  predictedImpactUk: string;
  actions: RuleAction[];
  status: 'open' | 'resolved';
  openedOn: string;
  resolvedOn: string | null;
  lastSeenOn: string;
}

export interface StateOut {
  weekStart: string;
  evaluatedOn: string;
  state: ProgramState;
  source: 'rule' | 'plan' | 'default';
  ruleId: string | null;
  reasonUk: string;
  firedRules: string[];
}

export interface RuleOutput {
  warnings: WarningOut[];
  recommendations: RecommendationOut[];
  states: StateOut[];
  /** Метрики з правил, яких рушій не знає (правило з ними ніколи не спрацює). */
  unknownMetrics: string[];
}

// ---------------------------------------------------------------------------
// Довідники текстів
// ---------------------------------------------------------------------------

const DSL_LABELS: Record<string, string> = {
  e1rm_main_lift: 'e1RM основного руху',
  same_load_rpe_drift_ge_1_0: 'Дрейф RPE ≥ +1 при тій самій вазі',
  monotony_7d: 'Монотонність тижня',
  strain_percentile_12w: 'Strain, перцентиль за 12 тижнів',
  push_pull_ratio_14d: 'Тяга / жим за 14 днів',
  bad_main_lift_exposure: 'Погані експозиції основних рухів',
  e1rm_slope_28d: 'Нахил e1RM за 28 днів',
  actual_top_set_rpe_delta: 'RPE топ-сету проти плану',
  program_state: 'Стан програми',
  accumulated_fatigue_open: 'Відкрите попередження «Накопичення втоми»',
};
const CATALOG_LABELS = Object.fromEntries(metricDefinitions.map((m) => [m.key, m.name_uk]));

/** Людська назва метрики DSL або каталогу. */
export const metricLabel = (name: string) =>
  DSL_LABELS[name] ??
  CATALOG_LABELS[name] ??
  (name.endsWith('_open') ? `Відкрите попередження «${name.slice(0, -'_open'.length)}»` : name);

const TARGET_LABELS: Record<string, string> = {
  accessories: 'Аксесуари',
  main_lifts: 'Основні рухи',
  exercise: 'Вага топ-сету',
};

const PINNED: Record<string, { title: string; action: string; impact: string; scope: RecommendationOut['scope'] }> = {
  reduce_accessory_volume: {
    title: 'Зменшити обсяг аксесуарів',
    action: 'Зняти один аксесуар на сесію або −30% підходів аксесуарів; основні рухи без змін.',
    impact: 'Знизить монотонність і strain без втрати специфічності.',
    scope: 'next_week',
  },
  rebalance_patterns: {
    title: 'Вирівняти баланс тяга / жим',
    action: 'Додати 3–5 підходів горизонтальної або вертикальної тяги на тиждень перед новим приростом жимового обсягу.',
    impact: 'Покращить баланс патернів і толерантність плечей у межах блоку.',
    scope: 'block',
  },
};

const STATE_RANK: Record<ProgramState, number> = { BUILD: 0, PIVOT: 1, HOLD: 2, DELOAD: 3 };
const SEVERITY_RANK: Record<string, number> = { info: 0, watch: 1, warning: 2, high: 3, critical: 4 };

// ---------------------------------------------------------------------------
// Утиліти
// ---------------------------------------------------------------------------

const fmt = (value: number, digits = 1) => {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  return String(rounded).replace('-', '−');
};
const signed = (value: number, digits = 1) => `${value > 0 ? '+' : ''}${fmt(value, digits)}`;
const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

function compare(actual: number | string | boolean, op: Op, expected: number | string | boolean) {
  if (op === '=') return actual === expected;
  if (typeof actual !== 'number' || typeof expected !== 'number') return false;
  switch (op) {
    case '<':
      return actual < expected;
    case '<=':
      return actual <= expected;
    case '>':
      return actual > expected;
    case '>=':
      return actual >= expected;
  }
}

function windowDays(window: string | undefined, fallback: number) {
  const match = window?.match(/^(\d+)([dw])$/);
  if (!match) return fallback;
  return Number(match[1]) * (match[2] === 'w' ? 7 : 1);
}

function opText(op: Op, value: number | string | boolean) {
  const symbol = { '<': '<', '<=': '≤', '>': '>', '>=': '≥', '=': '=' }[op];
  return `поріг ${symbol} ${typeof value === 'number' ? fmt(value, 2) : String(value)}`;
}

// ---------------------------------------------------------------------------
// Індекс метрик
// ---------------------------------------------------------------------------

class MetricIndex {
  private readonly values = new Map<string, number>();
  readonly weeks: string[];
  /** session-рівень по вправі: [{date, exercise, metric, value}] */
  readonly sessionExercise: Array<{ date: string; day: number; exercise: string; metric: string; value: number }> = [];

  constructor(rows: MetricRow[]) {
    const weeks = new Set<string>();
    for (const row of rows) {
      this.values.set(`${row.periodType}|${row.periodKey}|${row.scopeType}|${row.scopeKey}|${row.metricKey}`, row.value);
      if (row.periodType === 'week') weeks.add(row.periodKey);
      if (row.periodType === 'session' && row.scopeType === 'exercise') {
        this.sessionExercise.push({
          date: row.periodStart,
          day: dayNumber(row.periodStart),
          exercise: row.scopeKey,
          metric: row.metricKey,
          value: row.value,
        });
      }
    }
    this.weeks = [...weeks].sort();
  }

  week(week: string, metric: string, scopeType = 'total', scopeKey = '') {
    return this.values.get(`week|${week}|${scopeType}|${scopeKey}|${metric}`);
  }

  day(date: string, metric: string) {
    return this.values.get(`day|${date}|total||${metric}`);
  }
}

// ---------------------------------------------------------------------------
// Розв'язання метрик DSL
// ---------------------------------------------------------------------------

interface EvalContext {
  index: MetricIndex;
  input: RuleInput;
  week: string;
  evalDay: number;
  openCodes: Set<string>;
  programState: ProgramState | null;
  programStateReason: string;
}

/** Скалярне значення або значення по сутностях (вправах). */
type Resolved =
  | { kind: 'scalar'; value: number | string | boolean; display: string }
  | { kind: 'entities'; values: Record<string, { value: number; display: string }> }
  | { kind: 'missing'; reason: string };

const missing = (reason: string): Resolved => ({ kind: 'missing', reason });

function priorWeeks(ctx: EvalContext, days: number) {
  const start = dayNumber(ctx.week) - days;
  return ctx.index.weeks.filter((w) => w < ctx.week && dayNumber(w) >= start);
}

function resolveMetric(ctx: EvalContext, name: string, window?: string): Resolved {
  const { index, week } = ctx;

  if (name.endsWith('_open')) {
    const code = name.slice(0, -'_open'.length);
    const open = ctx.openCodes.has(code);
    return { kind: 'scalar', value: open, display: open ? 'так' : 'ні' };
  }
  if (name === 'program_state') {
    return ctx.programState
      ? { kind: 'scalar', value: ctx.programState, display: `${ctx.programState} — ${ctx.programStateReason}` }
      : missing('стан ще не визначено');
  }
  if (name === 'monotony_7d') {
    const value = index.week(week, 'monotony');
    return value === undefined ? missing('немає sRPE') : { kind: 'scalar', value, display: fmt(value, 2) };
  }
  if (name.startsWith('strain_percentile_')) {
    const days = windowDays(name.slice('strain_percentile_'.length), 84);
    const current = index.week(week, 'strain');
    const history = [...priorWeeks(ctx, days), week]
      .map((w) => index.week(w, 'strain'))
      .filter((v): v is number => v !== undefined);
    if (current === undefined || history.length < 4) return missing('менше 4 тижнів strain');
    const pct = (history.filter((v) => v <= current).length / history.length) * 100;
    return { kind: 'scalar', value: pct, display: `${Math.round(pct)}-й (strain ${Math.round(current)})` };
  }
  if (name.startsWith('push_pull_ratio')) {
    const days = windowDays(name.slice('push_pull_ratio_'.length) || window, 7);
    const weeks = [...priorWeeks(ctx, days - 7), week];
    const sum = (patterns: string[]) =>
      weeks.reduce(
        (acc, w) => acc + patterns.reduce((a, p) => a + (index.week(w, 'fractional_sets', 'pattern', p) ?? 0), 0),
        0,
      );
    const push = sum(['horizontal_press', 'vertical_press']);
    const pull = sum(['horizontal_pull', 'vertical_pull']);
    if (push === 0) return missing('немає жимових підходів');
    return { kind: 'scalar', value: pull / push, display: `${fmt(pull / push, 2)} (${fmt(pull)} / ${fmt(push)} підх.)` };
  }
  if (name === 'e1rm_slope_28d') {
    const values: Record<string, { value: number; display: string }> = {};
    for (const lift of ctx.input.mainLifts) {
      const value = index.week(week, 'e1rm_slope_28d', 'exercise', lift);
      if (value !== undefined) values[lift] = { value, display: `${signed(value)}%/тижд` };
    }
    return Object.keys(values).length ? { kind: 'entities', values } : missing('мало точок e1RM');
  }
  if (name === 'actual_top_set_rpe_delta') {
    // Остання сесія тижня по кожній вправі з запланованим топ-сетом
    const start = dayNumber(week);
    const latest = new Map<string, { day: number; value: number }>();
    for (const r of index.sessionExercise) {
      if (r.metric !== 'top_set_rpe_delta' || r.day < start || r.day > ctx.evalDay) continue;
      const prev = latest.get(r.exercise);
      if (!prev || r.day > prev.day) latest.set(r.exercise, { day: r.day, value: r.value });
    }
    if (latest.size === 0) return missing('немає топ-сетів з цільовим RPE');
    const values: Record<string, { value: number; display: string }> = {};
    for (const [exercise, v] of latest) values[exercise] = { value: v.value, display: `${signed(v.value)} RPE` };
    return { kind: 'entities', values };
  }

  // Загальний випадок: метрика з каталогу на рівні тижня, інакше останній день тижня
  const weekly = index.week(week, name);
  if (weekly !== undefined) return { kind: 'scalar', value: weekly, display: fmt(weekly, 2) };
  for (let d = ctx.evalDay; d >= dayNumber(week); d -= 1) {
    const daily = index.day(isoFromDayNumber(d), name);
    if (daily !== undefined) return { kind: 'scalar', value: daily, display: fmt(daily, 2) };
  }
  return missing('невідома метрика');
}

function resolveDelta(ctx: EvalContext, name: string, compareTo: string): Resolved {
  const { index, week } = ctx;
  const seriesFor = (metric: string, scopeType: string, scopeKey: string) => {
    const current = index.week(week, metric, scopeType, scopeKey);
    if (current === undefined) return null;
    const prior = priorWeeks(ctx, 42)
      .map((w) => index.week(w, metric, scopeType, scopeKey))
      .filter((v): v is number => v !== undefined);
    if (prior.length === 0) return null;
    const base =
      compareTo === 'previous'
        ? prior.at(-1)!
        : compareTo === 'rolling_mean'
          ? mean(prior.slice(-3))
          : Math.max(...prior);
    if (base === 0) return null;
    return { current, base, pct: ((current - base) / base) * 100 };
  };

  if (name === 'e1rm_main_lift') {
    const values: Record<string, { value: number; display: string }> = {};
    for (const lift of ctx.input.mainLifts) {
      const s = seriesFor('e1rm_rir_adjusted', 'exercise', lift);
      if (s) values[lift] = { value: s.pct, display: `${signed(s.pct)}% (${fmt(s.base)} → ${fmt(s.current)} кг)` };
    }
    return Object.keys(values).length ? { kind: 'entities', values } : missing('немає e1RM за два тижні');
  }
  const s = seriesFor(name, 'total', '');
  return s ? { kind: 'scalar', value: s.pct, display: `${signed(s.pct)}% (${fmt(s.base)} → ${fmt(s.current)})` } : missing('немає бази');
}

function resolveCount(ctx: EvalContext, name: string, window: string): Resolved {
  const days = windowDays(window, 14);
  const from = ctx.evalDay - days + 1;
  const inWindow = (day: number) => day >= from && day <= ctx.evalDay;

  const driftThreshold = name.match(/^same_load_rpe_drift_ge_(\d+)_(\d+)$/);
  if (driftThreshold) {
    const threshold = Number(`${driftThreshold[1]}.${driftThreshold[2]}`);
    const hits = ctx.input.driftExposures.filter((d) => inWindow(dayNumber(d.localDate)) && d.drift >= threshold);
    return {
      kind: 'scalar',
      value: hits.length,
      display: `${hits.length} за ${days} дн.${hits.length ? ` (${hits.map((h) => `${ctx.input.exerciseNames[h.exerciseKey] ?? h.exerciseKey} ${signed(h.drift, 2)}`).join(', ')})` : ''}`,
    };
  }

  if (name === 'bad_main_lift_exposure') {
    // Експозиція основного руху "погана", якщо знайома вага відчувалась на ≥ 1 RPE важче
    // або e1RM сесії ≥ 3% нижче найкращого за попередні 42 дні.
    const bad: string[] = [];
    for (const lift of ctx.input.mainLifts) {
      const sessions = ctx.index.sessionExercise.filter((r) => r.exercise === lift && r.metric === 'e1rm_rir_adjusted');
      for (const s of sessions.filter((r) => inWindow(r.day))) {
        const prior = sessions.filter((r) => r.day < s.day && r.day >= s.day - 42).map((r) => r.value);
        const drop = prior.length ? (s.value / Math.max(...prior) - 1) * 100 : 0;
        const drift = ctx.input.driftExposures.find((d) => d.exerciseKey === lift && d.localDate === s.date)?.drift ?? 0;
        if (drop <= -3 || drift >= 1) {
          bad.push(`${ctx.input.exerciseNames[lift] ?? lift} ${shortDate(s.date)}${drop <= -3 ? ` e1RM ${signed(drop)}%` : ''}${drift >= 1 ? ` дрейф ${signed(drift, 2)}` : ''}`);
        }
      }
    }
    return { kind: 'scalar', value: bad.length, display: `${bad.length} за ${days} дн.${bad.length ? ` (${bad.join('; ')})` : ''}` };
  }

  return missing('невідомий лічильник');
}

// ---------------------------------------------------------------------------
// Обчислення дерева умов
// ---------------------------------------------------------------------------

interface EvalResult {
  passed: boolean;
  evidence: Evidence[];
  entities: string[];
  unknown: string[];
}

function leaf(ctx: EvalContext, label: string, resolved: Resolved, op: Op, expected: number | string | boolean, name: string): EvalResult {
  const threshold = opText(op, expected);
  if (resolved.kind === 'missing') {
    return {
      passed: false,
      evidence: [{ label, value: `немає даних: ${resolved.reason}`, passed: false }],
      entities: [],
      unknown: resolved.reason === 'невідома метрика' || resolved.reason === 'невідомий лічильник' ? [name] : [],
    };
  }
  if (resolved.kind === 'scalar') {
    const passed = compare(resolved.value, op, expected);
    const value = typeof expected === 'number' ? `${resolved.display}; ${threshold}` : resolved.display;
    return { passed, evidence: [{ label, value, passed }], entities: [], unknown: [] };
  }
  const matched = Object.entries(resolved.values).filter(([, v]) => compare(v.value, op, expected));
  const shown = matched.length ? matched : Object.entries(resolved.values);
  return {
    passed: matched.length > 0,
    evidence: [
      {
        label,
        value: `${shown.map(([key, v]) => `${ctx.input.exerciseNames[key] ?? key} ${v.display}`).join('; ')}; ${threshold}`,
        passed: matched.length > 0,
      },
    ],
    entities: matched.map(([key]) => key),
    unknown: [],
  };
}

function evaluate(ctx: EvalContext, expr: RuleExpr): EvalResult {
  if ('all' in expr || 'any' in expr) {
    const parts = ('all' in expr ? expr.all : expr.any).map((e) => evaluate(ctx, e));
    const passed = 'all' in expr ? parts.every((p) => p.passed) : parts.some((p) => p.passed);
    // Для "any" докази беремо лише з гілок, що спрацювали
    const relevant = 'any' in expr && passed ? parts.filter((p) => p.passed) : parts;
    return {
      passed,
      evidence: relevant.flatMap((p) => p.evidence),
      entities: [...new Set(relevant.flatMap((p) => p.entities))],
      unknown: parts.flatMap((p) => p.unknown),
    };
  }
  if ('not' in expr) {
    const inner = evaluate(ctx, expr.not);
    return { ...inner, passed: !inner.passed, entities: [] };
  }
  if ('metric' in expr) {
    const m = expr.metric;
    const label = metricLabel(m.metric);
    return leaf(ctx, label, resolveMetric(ctx, m.metric, m.window), m.op, m.value, m.metric);
  }
  if ('delta' in expr) {
    const d = expr.delta;
    const base = metricLabel(d.metric);
    const label = `Зміна «${base}» до ${d.compareTo === 'previous' ? 'попереднього тижня' : d.compareTo === 'rolling_mean' ? 'середнього за 3 тижні' : 'найкращого за 6 тижнів'}`;
    return leaf(ctx, label, resolveDelta(ctx, d.metric, d.compareTo), d.op, d.value, d.metric);
  }
  const c = expr.count;
  const label = metricLabel(c.metric);
  return leaf(ctx, label, resolveCount(ctx, c.metric, c.window), c.op, c.value, c.metric);
}

function referencedMetrics(expr: RuleExpr): string[] {
  if ('all' in expr) return expr.all.flatMap(referencedMetrics);
  if ('any' in expr) return expr.any.flatMap(referencedMetrics);
  if ('not' in expr) return referencedMetrics(expr.not);
  if ('metric' in expr) return [expr.metric.metric];
  if ('delta' in expr) return [expr.delta.metric];
  return [expr.count.metric];
}

// ---------------------------------------------------------------------------
// Тексти дій
// ---------------------------------------------------------------------------

function describeActions(actions: RuleAction[], entityNames: string[]) {
  const parts: string[] = [];
  for (const a of actions) {
    switch (a.type) {
      case 'adjust_volume_pct':
        parts.push(`${TARGET_LABELS[a.target] ?? a.target}: обсяг ${signed(a.value * 100, 0)}%`);
        break;
      case 'adjust_intensity_pct':
        parts.push(
          `${TARGET_LABELS[a.target] ?? a.target} ${signed(a.value * 100)}% наступного разу${entityNames.length ? ` (${entityNames.join(', ')})` : ''}`,
        );
        break;
      case 'adjust_frequency':
        parts.push(`${TARGET_LABELS[a.target] ?? a.target}: частота ${signed(a.value, 0)} на тиждень`);
        break;
      case 'set_failure_cap':
        parts.push(a.value === 0 ? 'Без підходів до відмови' : `Не більше ${a.value} підходів до відмови`);
        break;
      case 'change_rep_zone':
        parts.push(`${TARGET_LABELS[a.target] ?? a.target}: повтори ${a.from} → ${a.to}`);
        break;
      case 'set_program_state':
        parts.push(`Стан програми → ${a.value}`);
        break;
    }
  }
  return parts.join('; ');
}

function predictedImpact(actions: RuleAction[]) {
  if (actions.some((a) => a.type === 'set_failure_cap') && actions.some((a) => a.type === 'adjust_volume_pct')) {
    return 'Поверне готовність і силу без втрати специфічності основних рухів.';
  }
  if (actions.some((a) => a.type === 'adjust_intensity_pct')) {
    return 'Поверне топ-сет у цільовий RPE і не накопичить зайвої втоми.';
  }
  return 'Тримає програму в межах плану.';
}

function recommendationScope(actions: RuleAction[]): RecommendationOut['scope'] {
  if (actions.some((a) => (a.type === 'adjust_intensity_pct' || a.type === 'adjust_volume_pct') && a.target === 'exercise')) {
    return 'next_session';
  }
  return 'next_week';
}

// ---------------------------------------------------------------------------
// Відтворення історії
// ---------------------------------------------------------------------------

interface Firing {
  rule: RuleDef;
  result: EvalResult;
}

export function evaluateRules(input: RuleInput): RuleOutput {
  const index = new MetricIndex(input.rows);
  const asOfDay = dayNumber(input.asOf);
  const names = (keys: string[]) => keys.map((k) => input.exerciseNames[k] ?? k);

  // Фази: спершу правила на "сирих" метриках, потім ті, що читають відкриті попередження,
  // потім ті, що читають стан програми.
  const phaseOf = (rule: RuleDef) => {
    const metrics = referencedMetrics(rule.condition);
    if (metrics.includes('program_state')) return 2;
    if (metrics.some((m) => m.endsWith('_open'))) return 1;
    return 0;
  };
  const phases = [0, 1, 2].map((p) =>
    input.rules.filter((r) => phaseOf(r) === p).sort((a, b) => b.priority - a.priority),
  );

  const warnings: WarningOut[] = [];
  const recommendations: RecommendationOut[] = [];
  const states: StateOut[] = [];
  const unknown = new Set<string>();
  const openWarning = new Map<string, WarningOut>();
  const openRecs = new Map<string, RecommendationOut>();
  const lastResolved = new Map<string, number>(); // ключ події -> день зняття
  const dismissed = new Set(input.dismissedWarningIds ?? []);
  /** Відкриті попередження, які тренер не відхилив. */
  const effectiveOpen = () => [...openWarning.values()].filter((w) => !dismissed.has(w.id));

  const warningCode = (rule: RuleDef) =>
    rule.actions.find((a): a is Extract<RuleAction, { type: 'open_warning' }> => a.type === 'open_warning')?.code ?? rule.id;

  /** Життєвий цикл однієї події: відкрити / оновити / зняти з урахуванням cooldown. */
  function lifecycle<T extends WarningOut | RecommendationOut>(
    key: string,
    open: Map<string, T>,
    list: T[],
    fired: boolean,
    day: number,
    rule: RuleDef,
    build: () => Omit<T, 'id' | 'status' | 'openedOn' | 'resolvedOn' | 'lastSeenOn'>,
  ) {
    const iso = isoFromDayNumber(day);
    const existing = open.get(key);
    const cooldownDays = rule.cooldownHours / 24;
    if (fired) {
      if (existing && rule.repeatPolicy === 'every_eval_window') {
        existing.status = 'resolved';
        existing.resolvedOn = iso;
        open.delete(key);
      } else if (existing) {
        Object.assign(existing, build(), { lastSeenOn: iso });
        return;
      }
      // Повторне спрацювання в межах cooldown -> перевідкриваємо ту саму подію
      const resolvedDay = lastResolved.get(key);
      if (resolvedDay !== undefined && day - resolvedDay < cooldownDays) {
        const previous = [...list].reverse().find((e) => e.id.startsWith(`${key}:`));
        if (previous) {
          Object.assign(previous, build(), { status: 'open', resolvedOn: null, lastSeenOn: iso });
          open.set(key, previous);
          return;
        }
      }
      const event = { ...build(), id: `${key}:${iso}`, status: 'open', openedOn: iso, resolvedOn: null, lastSeenOn: iso } as T;
      list.push(event);
      open.set(key, event);
      return;
    }
    // Не спрацювало: знімаємо, якщо подія відкрита довше за cooldown
    if (existing && day - dayNumber(existing.openedOn) >= cooldownDays) {
      existing.status = 'resolved';
      existing.resolvedOn = iso;
      open.delete(key);
      lastResolved.set(key, day);
    }
  }

  function apply(firing: Firing | null, rule: RuleDef, day: number, week: string, state: ProgramState | null) {
    const fired = firing !== null;
    const result = firing?.result;
    const entityNames = result ? names(result.entities) : [];
    const snapshot = (result?.evidence ?? []).filter((e) => e.passed).map((e) => ({ label: e.label, value: e.value }));
    const summary = (result?.evidence ?? []).filter((e) => e.passed).map((e) => `${e.label}: ${e.value}`).join('. ');

    if (rule.category === 'warning') {
      lifecycle(rule.id, openWarning, warnings, fired, day, rule, () => ({
        ruleId: rule.id,
        code: warningCode(rule),
        titleUk: rule.titleUk,
        severity: (rule.severity === 'info' ? 'watch' : rule.severity) as WarningOut['severity'],
        confidence: rule.baseConfidence,
        basis: rule.basis,
        entityLabelUk: entityNames.length ? entityNames.join(' / ') : `Тиждень від ${shortDate(week)}`,
        entityKeys: result?.entities ?? [],
        triggerSummaryUk: summary,
        recommendedActionUk: describeActions(rule.actions, entityNames) || 'Спостерігати: дій поки не потрібно.',
        metricSnapshot: snapshot,
      }));
    } else {
      // safety_first: у HOLD / DELOAD не пропонуємо збільшувати навантаження
      const increases = rule.actions.some(
        (a) => (a.type === 'adjust_intensity_pct' || a.type === 'adjust_volume_pct') && a.value > 0,
      );
      const suppressed = increases && (state === 'DELOAD' || state === 'HOLD');
      lifecycle(rule.id, openRecs, recommendations, fired && !suppressed, day, rule, () => ({
        ruleId: rule.id,
        code: rule.id,
        titleUk: entityNames.length ? `${rule.titleUk}: ${entityNames.join(', ')}` : rule.titleUk,
        priority: rule.priority,
        confidence: rule.baseConfidence,
        basis: rule.basis,
        scope: recommendationScope(rule.actions),
        actionSummaryUk: [describeActions(rule.actions, entityNames), summary].filter(Boolean).join('. Підстава — '),
        predictedImpactUk: predictedImpact(rule.actions),
        actions: rule.actions,
      }));
    }

    // Закріплені рекомендації живуть, поки живе правило — і поки тренер не відхилив
    // попередження, з якого вони випливають
    const parentDismissed = rule.category === 'warning' && dismissed.has(openWarning.get(rule.id)?.id ?? '');
    for (const action of rule.actions) {
      if (action.type !== 'pin_recommendation') continue;
      const text = PINNED[action.code];
      lifecycle(`${rule.id}~${action.code}`, openRecs, recommendations, fired && !parentDismissed, day, rule, () => ({
        ruleId: rule.id,
        code: action.code,
        titleUk: text?.title ?? action.code,
        priority: action.priority,
        confidence: rule.baseConfidence,
        basis: rule.basis,
        scope: text?.scope ?? 'next_week',
        actionSummaryUk: text?.action ?? rule.titleUk,
        predictedImpactUk: text?.impact ?? '',
        actions: [action],
      }));
    }
  }

  function deriveState(week: string): Omit<StateOut, 'weekStart' | 'evaluatedOn' | 'firedRules'> {
    let best: Omit<StateOut, 'weekStart' | 'evaluatedOn' | 'firedRules'> = {
      state: 'BUILD',
      source: 'default',
      ruleId: null,
      reasonUk: 'Тригерів немає — продовжувати план.',
    };
    const consider = (candidate: typeof best) => {
      if (STATE_RANK[candidate.state] > STATE_RANK[best.state]) best = candidate;
    };
    const open = effectiveOpen().sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
    for (const w of open) {
      const rule = input.rules.find((r) => r.id === w.ruleId);
      const explicit = rule?.actions.find((a): a is Extract<RuleAction, { type: 'set_program_state' }> => a.type === 'set_program_state');
      if (explicit) consider({ state: explicit.value, source: 'rule', ruleId: w.ruleId, reasonUk: w.titleUk });
      else if (w.severity === 'critical') consider({ state: 'DELOAD', source: 'rule', ruleId: w.ruleId, reasonUk: w.titleUk });
      else if (w.severity === 'high') consider({ state: 'HOLD', source: 'rule', ruleId: w.ruleId, reasonUk: w.titleUk });
      else if (w.code.includes('balance')) consider({ state: 'PIVOT', source: 'rule', ruleId: w.ruleId, reasonUk: w.titleUk });
    }
    if (input.plannedDeloadWeeks.includes(week) && best.state !== 'DELOAD') {
      best = { state: 'DELOAD', source: 'plan', ruleId: null, reasonUk: 'Плановий розвантажувальний тиждень.' };
    }
    return best;
  }

  for (const week of index.weeks) {
    if (dayNumber(week) > asOfDay) continue;
    const evalDay = Math.min(dayNumber(week) + 6, asOfDay);
    const ctx: EvalContext = { index, input, week, evalDay, openCodes: new Set(), programState: null, programStateReason: '' };
    const fired: string[] = [];

    const runPhase = (rules: RuleDef[], state: ProgramState | null) => {
      ctx.openCodes = new Set(effectiveOpen().map((w) => w.code));
      const results = rules.map((rule) => ({ rule, result: evaluate(ctx, rule.condition) }));
      for (const { rule, result } of results) {
        result.unknown.forEach((m) => unknown.add(m));
        if (result.passed) fired.push(rule.id);
        apply(result.passed ? { rule, result } : null, rule, evalDay, week, state);
      }
    };

    runPhase(phases[0], null);
    runPhase(phases[1], null);
    const state = deriveState(week);
    ctx.programState = state.state;
    ctx.programStateReason = state.reasonUk;
    runPhase(phases[2], state.state);

    states.push({ weekStart: week, evaluatedOn: isoFromDayNumber(evalDay), firedRules: fired, ...state });
  }

  return { warnings, recommendations, states, unknownMetrics: [...unknown] };
}
