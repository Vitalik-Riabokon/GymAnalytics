import { z } from 'zod';
import { metricLabel, type Op, type RuleAction, type RuleDef, type RuleExpr } from './rules';

/**
 * Персональні налаштування правила для атлета (athlete_rule_overrides.params).
 *
 * Формат:
 *   {
 *     "thresholds": { "<метрика з умови>": 2.5 | { "value": 2.5, "op": ">=", "window": "21d", "compareTo": "baseline" } },
 *     "actions":    { "<type>" | "<type>:<target>": -0.3 },
 *     "cooldown_hours": 96,
 *     "severity": "warning",
 *     "priority": 80
 *   }
 *
 * Поріг шукається за назвою метрики в умові правила; якщо метрика зустрічається
 * кілька разів, змінюються всі її листки. Ключ, якого немає в правилі, — помилка:
 * інакше опечатка тихо вимикала б персоналізацію.
 */

const ops = ['<', '<=', '>', '>=', '='] as const;
const scalar = z.union([z.number(), z.string(), z.boolean()]);

const thresholdPatch = z.union([
  scalar,
  z
    .object({
      value: scalar.optional(),
      op: z.enum(ops).optional(),
      window: z.string().regex(/^\d+[dw]$/, 'вікно у форматі 14d або 4w').optional(),
      compareTo: z.enum(['baseline', 'previous', 'rolling_mean']).optional(),
    })
    .strict(),
]);

export const ruleParamsSchema = z
  .object({
    thresholds: z.record(z.string(), thresholdPatch).optional(),
    actions: z.record(z.string(), z.number()).optional(),
    cooldown_hours: z.number().int().min(0).max(24 * 90).optional(),
    severity: z.enum(['info', 'watch', 'warning', 'high', 'critical']).optional(),
    priority: z.number().int().min(0).max(1000).optional(),
  })
  .strict();

export type RuleParams = z.infer<typeof ruleParamsSchema>;

export interface OverrideResult {
  rule: RuleDef;
  /** Що саме змінено (для логу й інтерфейсу). */
  applied: string[];
  /** Що не вдалося застосувати; правило тоді працює з типовими значеннями цих частин. */
  issues: string[];
}

type Leaf =
  | Extract<RuleExpr, { metric: unknown }>['metric']
  | Extract<RuleExpr, { delta: unknown }>['delta']
  | Extract<RuleExpr, { count: unknown }>['count'];

/** Перебирає листки умови (метрика / дельта / лічильник). */
export function ruleLeaves(expr: RuleExpr): Array<{ kind: 'metric' | 'delta' | 'count'; leaf: Leaf }> {
  if ('all' in expr) return expr.all.flatMap(ruleLeaves);
  if ('any' in expr) return expr.any.flatMap(ruleLeaves);
  if ('not' in expr) return ruleLeaves(expr.not);
  if ('metric' in expr) return [{ kind: 'metric', leaf: expr.metric }];
  if ('delta' in expr) return [{ kind: 'delta', leaf: expr.delta }];
  return [{ kind: 'count', leaf: expr.count }];
}

/** Застосувати params до копії правила. Чиста функція: вихідне правило не змінюється. */
export function applyRuleOverride(base: RuleDef, rawParams: unknown): OverrideResult {
  const applied: string[] = [];
  const issues: string[] = [];
  const parsed = ruleParamsSchema.safeParse(rawParams ?? {});
  if (!parsed.success) {
    return {
      rule: base,
      applied,
      issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'params'}: ${i.message}`),
    };
  }
  const params = parsed.data;
  const rule: RuleDef = structuredClone(base);

  // Пороги умови
  const leaves = ruleLeaves(rule.condition);
  for (const [metric, patchRaw] of Object.entries(params.thresholds ?? {})) {
    const targets = leaves.filter((l) => l.leaf.metric === metric);
    if (targets.length === 0) {
      issues.push(`thresholds.${metric}: такої метрики немає в умові правила`);
      continue;
    }
    const patch = typeof patchRaw === 'object' ? patchRaw : { value: patchRaw };
    for (const { kind, leaf } of targets) {
      const parts: string[] = [];
      if (patch.value !== undefined) {
        if (typeof patch.value !== typeof leaf.value) {
          issues.push(`thresholds.${metric}: очікується ${typeof leaf.value}, отримано ${typeof patch.value}`);
          continue;
        }
        if (patch.value !== leaf.value) parts.push(`поріг ${String(leaf.value)} → ${String(patch.value)}`);
        (leaf as { value: number | string | boolean }).value = patch.value;
      }
      if (patch.op !== undefined) {
        if (typeof leaf.value !== 'number' && patch.op !== '=') {
          issues.push(`thresholds.${metric}: для нечислового порогу можливе лише "="`);
          continue;
        }
        if (patch.op !== leaf.op) parts.push(`оператор ${leaf.op} → ${patch.op}`);
        leaf.op = patch.op as Op;
      }
      if (patch.window !== undefined) {
        if (kind === 'delta') {
          issues.push(`thresholds.${metric}: у дельти немає вікна`);
        } else {
          if (patch.window !== leaf.window) parts.push(`вікно ${leaf.window ?? 'типове'} → ${patch.window}`);
          leaf.window = patch.window;
        }
      }
      if (patch.compareTo !== undefined) {
        if (kind !== 'delta') {
          issues.push(`thresholds.${metric}: compareTo є лише в дельти`);
        } else {
          const delta = leaf as Extract<RuleExpr, { delta: unknown }>['delta'];
          if (patch.compareTo !== delta.compareTo) parts.push(`база ${delta.compareTo} → ${patch.compareTo}`);
          delta.compareTo = patch.compareTo;
        }
      }
      if (parts.length) applied.push(`${metricLabel(metric)}: ${parts.join(', ')}`);
    }
  }

  // Числові значення дій: ключ "type" або "type:target"
  for (const [key, value] of Object.entries(params.actions ?? {})) {
    const [type, target] = key.split(':');
    const matched = rule.actions.filter(
      (a): a is Extract<RuleAction, { value: number }> =>
        a.type === type && 'value' in a && typeof a.value === 'number' && (target === undefined || ('target' in a && a.target === target)),
    );
    if (matched.length === 0) {
      issues.push(`actions.${key}: такої числової дії немає в правилі`);
      continue;
    }
    for (const action of matched) {
      if (action.value !== value) applied.push(`дія ${key}: ${action.value} → ${value}`);
      action.value = value;
    }
  }

  if (params.cooldown_hours !== undefined && params.cooldown_hours !== rule.cooldownHours) {
    applied.push(`пауза ${rule.cooldownHours} год → ${params.cooldown_hours} год`);
    rule.cooldownHours = params.cooldown_hours;
  }
  if (params.severity !== undefined && params.severity !== rule.severity) {
    applied.push(`серйозність ${rule.severity} → ${params.severity}`);
    rule.severity = params.severity;
  }
  if (params.priority !== undefined && params.priority !== rule.priority) {
    applied.push(`пріоритет ${rule.priority} → ${params.priority}`);
    rule.priority = params.priority;
  }

  // Якщо хоч одна частина невалідна — правило лишається типовим цілком:
  // наполовину застосована персоналізація гірша за жодну.
  if (issues.length) return { rule: base, applied: [], issues };
  return { rule, applied, issues };
}

/** Пороги правила для редактора: типове й чинне значення кожного листка. */
export function describeThresholds(base: RuleDef, effective: RuleDef) {
  const baseLeaves = ruleLeaves(base.condition);
  const effectiveLeaves = ruleLeaves(effective.condition);
  return baseLeaves.map(({ kind, leaf }, i) => {
    const current = effectiveLeaves[i].leaf;
    return {
      metric: leaf.metric,
      label: metricLabel(leaf.metric),
      kind,
      op: current.op,
      baseOp: leaf.op,
      value: current.value,
      baseValue: leaf.value,
      window: current.window ?? null,
      compareTo: 'compareTo' in current ? current.compareTo : null,
      overridden: current.value !== leaf.value || current.op !== leaf.op || current.window !== leaf.window ||
        ('compareTo' in current && 'compareTo' in leaf && current.compareTo !== leaf.compareTo),
    };
  });
}
