import { z } from 'zod';

export const evidenceBasisSchema = z.enum([
  'evidence_backed',
  'practice_backed',
  'heuristic_only',
]);

export const exerciseDefinitionSchema = z.object({
  id: z.string(),
  familyKey: z.string(),
  canonicalExerciseId: z.string(),
  parentExerciseId: z.string().optional(),
  key: z.string(),
  name: z.string(),
  equipmentType: z.enum([
    'barbell',
    'dumbbell',
    'machine',
    'cable',
    'bodyweight',
    'smith',
    'band',
    'other',
  ]),
  laterality: z.enum(['bilateral', 'unilateral', 'alternating']),
  loadModel: z.enum([
    'external_total',
    'external_per_side',
    'bodyweight_plus_external',
    'assisted_bodyweight',
    'machine_stack',
  ]),
  compareScope: z.enum(['variant_only', 'canonical_lineage', 'family']),
  supportsE1RM: z.boolean(),
  supportsPercentE1RM: z.boolean(),
  bodyweightCoeff: z.number().optional(),
  inheritanceMode: z.enum(['inherit_all', 'inherit_and_override', 'replace_maps']),
  basis: evidenceBasisSchema,
  muscles: z.array(
    z.object({
      muscleKey: z.string(),
      coeff: z.number(),
      role: z.enum(['primary', 'secondary', 'stabilizer']),
      basis: evidenceBasisSchema,
    }),
  ),
  patterns: z.array(
    z.object({
      patternKey: z.string(),
      coeff: z.number(),
      role: z.enum(['primary', 'secondary', 'stabilizer']),
      basis: evidenceBasisSchema,
    }),
  ),
});

const ruleMetricExprSchema = z.object({
  metric: z.string(),
  op: z.enum(['<', '<=', '>', '>=', '=']),
  value: z.union([z.number(), z.string(), z.boolean()]),
  scope: z.string().optional(),
  window: z.string().optional(),
});

const ruleDeltaExprSchema = z.object({
  metric: z.string(),
  compareTo: z.enum(['baseline', 'previous', 'rolling_mean']),
  op: z.enum(['<', '<=', '>', '>=', '=']),
  value: z.number(),
  scope: z.string().optional(),
  window: z.string().optional(),
});

const ruleCountExprSchema = z.object({
  metric: z.string(),
  op: z.enum(['<', '<=', '>', '>=', '=']),
  value: z.number(),
  window: z.string(),
});

export const ruleExprSchema: z.ZodType = z.lazy(() =>
  z.union([
    z.object({ all: z.array(ruleExprSchema) }),
    z.object({ any: z.array(ruleExprSchema) }),
    z.object({ not: ruleExprSchema }),
    z.object({ metric: ruleMetricExprSchema }),
    z.object({ delta: ruleDeltaExprSchema }),
    z.object({ count: ruleCountExprSchema }),
  ]),
);

export const ruleActionSchema = z.union([
  z.object({
    type: z.literal('open_warning'),
    code: z.string(),
    status: z.enum(['watch', 'warning', 'action']),
  }),
  z.object({
    type: z.literal('set_program_state'),
    value: z.enum(['BUILD', 'HOLD', 'PIVOT', 'DELOAD']),
  }),
  z.object({
    type: z.literal('adjust_volume_pct'),
    target: z.string(),
    value: z.number(),
  }),
  z.object({
    type: z.literal('adjust_intensity_pct'),
    target: z.string(),
    value: z.number(),
  }),
  z.object({
    type: z.literal('adjust_frequency'),
    target: z.string(),
    value: z.number(),
  }),
  z.object({
    type: z.literal('set_failure_cap'),
    value: z.number(),
  }),
  z.object({
    type: z.literal('change_rep_zone'),
    target: z.string(),
    from: z.string(),
    to: z.string(),
  }),
  z.object({
    type: z.literal('pin_recommendation'),
    code: z.string(),
    priority: z.number(),
  }),
]);

export const ruleDefinitionSchema = z.object({
  id: z.string(),
  category: z.enum(['warning', 'progression']),
  basis: evidenceBasisSchema,
  condition: ruleExprSchema,
  severity: z.enum(['info', 'watch', 'warning', 'high', 'critical']),
  baseConfidence: z.enum(['low', 'medium', 'high']),
  requiredInputs: z.array(z.string()),
  action: z.array(ruleActionSchema),
  priority: z.number(),
  conflictResolution: z.enum([
    'safety_first',
    'highest_priority',
    'highest_confidence',
  ]),
  cooldownHours: z.number(),
  repeatPolicy: z.enum([
    'on_state_change',
    'on_severity_increase',
    'every_eval_window',
    'once_per_week',
  ]),
  enabled: z.boolean(),
});

export type ExerciseDefinition = z.infer<typeof exerciseDefinitionSchema>;
export type RuleDefinition = z.infer<typeof ruleDefinitionSchema>;
export type RuleAction = z.infer<typeof ruleActionSchema>;
export type EvidenceBasis = z.infer<typeof evidenceBasisSchema>;
