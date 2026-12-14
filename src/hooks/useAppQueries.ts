import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiSend } from '../api/client';
import type { TimeRange } from '../App';

export interface OverviewResponse {
  cards: {
    label: string;
    value: string;
    delta: string;
    status: 'neutral' | 'positive' | 'warning' | 'critical';
    sparkline: number[];
  }[];
  weeklyLabels: string[];
  e1rmSeries: { key: string; values: number[] }[];
  volumeSeries: number[];
  srpeSeries: number[];
  monotonySeries: number[];
  strainSeries: number[];
  muscleSets: {
    week: string;
    chest: number;
    back: number;
    legs: number;
    shoulders: number;
    arms: number;
  }[];
  intensityHeatmap: {
    week: string;
    z1: number;
    z2: number;
    z3: number;
    z4: number;
    z5: number;
  }[];
  readinessSeries: number[];
  sameLoadDrift: { week: string; label: string; value: number }[];
  movementBalance: {
    pushPullRatio: number;
    squatHingeRatio: number;
    upperLowerRatio: number;
    specificityShare: number;
  };
  warnings: {
    id: string;
    /** Правило, що відкрило подію (id події = '<rule_id>:<дата>'). */
    ruleId?: string;
    openedOn?: string | null;
    title: string;
    severity: 'watch' | 'warning' | 'high' | 'critical';
    confidence: 'low' | 'medium' | 'high';
    basis: 'evidence_backed' | 'practice_backed' | 'heuristic_only';
    entityLabel: string;
    triggerSummary: string;
    recommendedAction: string;
    metrics: { label: string; value: string }[];
    decision?: EventDecision | null;
  }[];
  recommendations: {
    id: string;
    title: string;
    priority: number;
    confidence: 'low' | 'medium' | 'high';
    basis: 'evidence_backed' | 'practice_backed' | 'heuristic_only';
    scope: 'next_session' | 'next_week' | 'block';
    actionSummary: string;
    predictedImpact: string;
    decision?: EventDecision | null;
  }[];
}

/** Рішення тренера щодо події рушія правил. */
export type EventDecision = 'accepted' | 'dismissed';

export function useOverviewQuery(timeRange: TimeRange, focusLift: string) {
  return useQuery({
    queryKey: ['overview', timeRange, focusLift],
    queryFn: () =>
      apiFetch<OverviewResponse>(`/api/overview?range=${timeRange}&focusLift=${focusLift}`),
  });
}

export function useTaxonomyQuery() {
  return useQuery({
    queryKey: ['taxonomy'],
    queryFn: () =>
      apiFetch<{
        exercises: {
          id?: string;
          key: string;
          name_uk: string;
          family_key: string;
          compare_scope: string;
          load_model: string;
          basis: 'evidence_backed' | 'practice_backed' | 'heuristic_only';
          muscles: { muscleKey: string; coeff: number }[];
          patterns: { patternKey: string; coeff: number }[];
        }[];
      }>('/api/taxonomy'),
  });
}

export interface RuleThreshold {
  metric: string;
  label: string;
  kind: 'metric' | 'delta' | 'count';
  op: '<' | '<=' | '>' | '>=' | '=';
  baseOp: '<' | '<=' | '>' | '>=' | '=';
  value: number | string | boolean;
  baseValue: number | string | boolean;
  window: string | null;
  compareTo: string | null;
  overridden: boolean;
}

export interface RuleParams {
  thresholds?: Record<string, number | string | boolean>;
  cooldown_hours?: number;
}

export interface RuleCatalogItem {
  id: string;
  category: string;
  title_uk: string;
  basis: 'evidence_backed' | 'practice_backed' | 'heuristic_only';
  severity: string;
  base_confidence: string;
  required_inputs: string[];
  priority: number;
  cooldown_hours: number;
  base_cooldown_hours: number;
  enabled: boolean;
  base_enabled: boolean;
  thresholds: RuleThreshold[];
  override: {
    enabled: boolean | null;
    params: RuleParams;
    applied: string[];
    issues: string[];
    updatedAt: string;
  } | null;
}

export function useRulesQuery() {
  return useQuery({
    queryKey: ['rules'],
    queryFn: () => apiFetch<{ rules: RuleCatalogItem[] }>('/api/rules'),
  });
}

/** Усе, що залежить від рішень рушія правил, після зміни треба перечитати. */
function useInvalidateRuleOutput() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['overview'] }),
      queryClient.invalidateQueries({ queryKey: ['rule-history'] }),
      queryClient.invalidateQueries({ queryKey: ['rules'] }),
    ]);
}

/** Прийняти / відхилити подію або скасувати рішення (decision = null). */
export function useEventDecision() {
  const invalidate = useInvalidateRuleOutput();
  return useMutation({
    mutationFn: ({ kind, id, decision }: { kind: 'warning' | 'recommendation'; id: string; decision: EventDecision | null }) =>
      apiSend<{ ok: true }>(
        `/api/events/${kind}/${encodeURIComponent(id)}/decision`,
        decision ? 'PUT' : 'DELETE',
        decision ? { decision } : undefined,
      ),
    onSettled: invalidate,
  });
}

/** Зберегти персональні пороги правила (params = null — скинути до типових). */
export function useRuleOverride() {
  const invalidate = useInvalidateRuleOutput();
  return useMutation({
    mutationFn: ({ ruleId, enabled, params }: { ruleId: string; enabled: boolean | null; params: RuleParams | null }) =>
      params === null && enabled === null
        ? apiSend<{ ok: true; state: string | null }>(`/api/rules/${encodeURIComponent(ruleId)}/override`, 'DELETE')
        : apiSend<{ ok: true; state: string | null; applied: string[] }>(
            `/api/rules/${encodeURIComponent(ruleId)}/override`,
            'PUT',
            { enabled, params: params ?? {} },
          ),
    onSuccess: invalidate,
  });
}

export function useProgramDraftQuery() {
  return useQuery({
    queryKey: ['program-draft'],
    queryFn: () =>
      apiFetch<{
        current: {
          day: string;
          label: string;
          stress: string;
          delta: string | null;
          exercises: string[];
        }[];
        next: {
          day: string;
          label: string;
          stress: string;
          delta: string | null;
          exercises: string[];
        }[];
      }>('/api/program-draft'),
  });
}

export function usePipelineQuery() {
  return useQuery({
    queryKey: ['pipeline'],
    queryFn: () =>
      apiFetch<{
        cadences: {
          cadence: string;
          basis: 'evidence_backed' | 'practice_backed' | 'heuristic_only';
          metrics: string[];
        }[];
        schemaSections: { title: string; code: string }[];
      }>('/api/pipeline'),
  });
}

export interface RuleHistoryResponse {
  states: {
    weekStart: string;
    evaluatedOn: string;
    state: 'BUILD' | 'HOLD' | 'PIVOT' | 'DELOAD';
    source: 'rule' | 'plan' | 'default';
    ruleId: string | null;
    reason: string;
    firedRules: string[];
  }[];
  events: {
    kind: 'warning' | 'recommendation';
    id: string;
    ruleId: string;
    title: string;
    severity: 'watch' | 'warning' | 'high' | 'critical' | null;
    status: 'open' | 'resolved';
    decision: EventDecision | null;
    openedOn: string;
    resolvedOn: string | null;
    detail: string;
  }[];
}

export function useRuleHistoryQuery() {
  return useQuery({
    queryKey: ['rule-history'],
    queryFn: () => apiFetch<RuleHistoryResponse>('/api/rules/history'),
  });
}
