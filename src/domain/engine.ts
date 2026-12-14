import { overviewSeed, ruleDefinitions, weeklyIndex } from './mockData';
import type { EvidenceBasis, RuleDefinition } from './contracts';

type Severity = 'watch' | 'warning' | 'high' | 'critical';
type Confidence = 'low' | 'medium' | 'high';

export interface WarningEvent {
  id: string;
  ruleId?: string;
  title: string;
  severity: Severity;
  confidence: Confidence;
  basis: EvidenceBasis;
  entityLabel: string;
  triggerSummary: string;
  recommendedAction: string;
  metrics: { label: string; value: string }[];
  decision?: 'accepted' | 'dismissed' | null;
}

export interface RecommendationItem {
  id: string;
  title: string;
  priority: number;
  confidence: Confidence;
  basis: EvidenceBasis;
  scope: 'next_session' | 'next_week' | 'block';
  actionSummary: string;
  predictedImpact: string;
  decision?: 'accepted' | 'dismissed' | null;
}

export interface MetricCardModel {
  label: string;
  value: string;
  delta: string;
  status: 'neutral' | 'positive' | 'warning' | 'critical';
  sparkline: number[];
}

function percentDelta(current: number, previous: number) {
  if (previous === 0) {
    return 0;
  }

  return ((current - previous) / previous) * 100;
}

function getRecentWindow<T>(series: T[], length: number) {
  return series.slice(Math.max(0, series.length - length));
}

function getRule(ruleId: string): RuleDefinition {
  const found = ruleDefinitions.find((rule) => rule.id === ruleId);

  if (!found) {
    throw new Error(`Missing rule ${ruleId}`);
  }

  return found;
}

export function getOverviewWindow(range: string) {
  if (range === '7d') {
    return 4;
  }

  if (range === '28d') {
    return 6;
  }

  return 8;
}

export function deriveWarnings() {
  const warnings: WarningEvent[] = [];
  const squatSeries = overviewSeed.e1rmSeries.back_squat;
  const deadliftSeries = overviewSeed.e1rmSeries.deadlift;
  const lastSquat = squatSeries.at(-1) ?? 0;
  const prevSquat = squatSeries.at(-3) ?? lastSquat;
  const lastDeadlift = deadliftSeries.at(-1) ?? 0;
  const prevDeadlift = deadliftSeries.at(-3) ?? lastDeadlift;
  const squatDelta = percentDelta(lastSquat, prevSquat);
  const deadliftDelta = percentDelta(lastDeadlift, prevDeadlift);
  const driftCount = overviewSeed.sameLoadDrift.filter((item) => item.value >= 1).length;
  const latestMonotony = overviewSeed.weeklyMonotony.at(-2) ?? 0;
  const latestStrain = overviewSeed.weeklyStrain.at(-2) ?? 0;
  const peakStrain = Math.max(...overviewSeed.weeklyStrain);
  const strainPercentile = latestStrain >= peakStrain * 0.9 ? 92 : 70;
  const readinessLowDays = getRecentWindow(overviewSeed.readinessZDaily, 3).filter(
    (entry) => entry <= -1.5,
  ).length;
  const pushPullRatio = overviewSeed.movementBalance.pushPullRatio;

  if (squatDelta <= -2 && driftCount >= 2) {
    const rule = getRule('W01_accumulated_fatigue_perf');
    warnings.push({
      id: rule.id,
      title: 'Accumulated fatigue on lower-body strength exposures',
      severity: 'high',
      confidence: 'high',
      basis: rule.basis,
      entityLabel: 'Back Squat / Deadlift',
      triggerSummary:
        'e1RM is falling across repeated exposures while same-load difficulty is rising.',
      recommendedAction:
        'Reduce accessory volume 20-30%, keep heavy skill exposure, cap all work at non-failure.',
      metrics: [
        { label: 'Squat e1RM delta', value: `${squatDelta.toFixed(1)}%` },
        { label: 'Deadlift e1RM delta', value: `${deadliftDelta.toFixed(1)}%` },
        { label: 'Same-load drift count', value: `${driftCount} exposures >= +1.0 RPE` },
      ],
    });
  }

  if (latestMonotony > 2 && strainPercentile >= 90) {
    const rule = getRule('W03_monotony_strain_high');
    warnings.push({
      id: rule.id,
      title: 'High-stress week structure',
      severity: 'warning',
      confidence: 'medium',
      basis: rule.basis,
      entityLabel: 'Current microcycle',
      triggerSummary:
        'Load distribution is too flat while weekly stress remains near the top of the athlete baseline.',
      recommendedAction:
        'Break up stress concentration, pull accessory density down, and avoid another build week.',
      metrics: [
        { label: 'Monotony', value: latestMonotony.toFixed(2) },
        { label: 'Strain', value: latestStrain.toFixed(0) },
        { label: 'Strain percentile', value: `${strainPercentile}th` },
      ],
    });
  }

  if (pushPullRatio < 0.75) {
    const rule = getRule('W08_program_imbalance_push_pull');
    warnings.push({
      id: rule.id,
      title: 'Pulling volume is underweighted',
      severity: 'watch',
      confidence: 'medium',
      basis: rule.basis,
      entityLabel: 'Upper-body pattern balance',
      triggerSummary:
        'Push volume is outpacing pull volume, which can reduce upper-back support and skew load distribution.',
      recommendedAction:
        'Add 3-5 hard sets of horizontal or vertical pulling before increasing pressing volume again.',
      metrics: [
        { label: 'Push / Pull ratio', value: pushPullRatio.toFixed(2) },
        {
          label: 'Specificity share',
          value: `${(overviewSeed.movementBalance.specificityShare * 100).toFixed(0)}%`,
        },
      ],
    });
  }

  if (warnings.some((warning) => warning.id === 'W01_accumulated_fatigue_perf') && readinessLowDays >= 2) {
    const rule = getRule('W10_deload_required');
    warnings.push({
      id: rule.id,
      title: 'Deload state recommended',
      severity: 'critical',
      confidence: 'medium',
      basis: rule.basis,
      entityLabel: 'Next microcycle',
      triggerSummary:
        'Performance loss, readiness drawdown, and stress accumulation are aligned in the same decision window.',
      recommendedAction:
        'Shift next week to DELOAD: main-lift volume -20%, accessories -40 to -60%, failure work removed.',
      metrics: [
        { label: 'Low readiness days', value: `${readinessLowDays} of last 3` },
        { label: 'Program state', value: 'DELOAD candidate' },
      ],
    });
  }

  return warnings.sort((left, right) => {
    const rank = { critical: 4, high: 3, warning: 2, watch: 1 };
    return rank[right.severity] - rank[left.severity];
  });
}

export function deriveProgramState(warnings: WarningEvent[]) {
  if (warnings.some((warning) => warning.severity === 'critical')) {
    return 'DELOAD';
  }

  if (warnings.some((warning) => warning.severity === 'high')) {
    return 'HOLD';
  }

  if (warnings.some((warning) => warning.id === 'W08_program_imbalance_push_pull')) {
    return 'PIVOT';
  }

  return 'BUILD';
}

export function deriveRecommendations(warnings: WarningEvent[]): RecommendationItem[] {
  const recommendations: RecommendationItem[] = [];

  if (warnings.some((warning) => warning.id === 'W10_deload_required')) {
    recommendations.push({
      id: 'R01_deload_apply',
      title: 'Apply deload template to next week',
      priority: 100,
      confidence: 'high',
      basis: 'practice_backed',
      scope: 'next_week',
      actionSummary:
        'Reduce accessory volume 45%, keep main lifts at 82-85% e1RM, zero failure sets, and reduce axial fatigue exposure.',
      predictedImpact: 'Should restore readiness while preserving lift specificity.',
    });
  }

  if (warnings.some((warning) => warning.id === 'W01_accumulated_fatigue_perf')) {
    recommendations.push({
      id: 'R02_lower_fatigue',
      title: 'Strip fatigue from lower-body accessories',
      priority: 90,
      confidence: 'high',
      basis: 'practice_backed',
      scope: 'next_week',
      actionSummary:
        'Remove one quad accessory slot, reduce RDL volume, and maintain only one heavy squat exposure.',
      predictedImpact: 'Lowers fatigue without losing heavy practice frequency.',
    });
  }

  if (warnings.some((warning) => warning.id === 'W08_program_imbalance_push_pull')) {
    recommendations.push({
      id: 'R03_rebalance_pull',
      title: 'Rebalance push/pull exposure',
      priority: 65,
      confidence: 'medium',
      basis: 'heuristic_only',
      scope: 'block',
      actionSummary:
        'Add chest-supported row volume and replace one pressing accessory slot with upper-back work.',
      predictedImpact: 'Improves pattern balance and shoulder tolerance across the block.',
    });
  }

  return recommendations.sort((left, right) => right.priority - left.priority);
}

export function getOverviewModel(range: string, focusLift: string) {
  const window = getOverviewWindow(range);
  const warnings = deriveWarnings();
  const recommendations = deriveRecommendations(warnings);
  const programState = deriveProgramState(warnings);

  const e1rmSeries = Object.entries(overviewSeed.e1rmSeries)
    .filter(([key]) => focusLift === 'all' || focusLift === key)
    .map(([key, values]) => ({
      key,
      values: getRecentWindow(values, window),
    }));

  const weeklyLabels = getRecentWindow(weeklyIndex, window);

  const cards: MetricCardModel[] = [
    {
      label: 'Program State',
      value: programState,
      delta: warnings[0]?.title ?? 'No blocking warnings',
      status:
        programState === 'DELOAD'
          ? 'critical'
          : programState === 'HOLD'
            ? 'warning'
            : 'positive',
      sparkline: overviewSeed.weeklyMonotony.slice(-window),
    },
    {
      label: 'Weekly Hard Sets',
      value: `${overviewSeed.currentWeekSummary.weeklyHardSets}`,
      delta: 'Priority muscle at 11 credited hard sets',
      status: 'neutral',
      sparkline: overviewSeed.weeklyMuscleHardSets
        .slice(-window)
        .map((entry) => entry.legs + entry.back + entry.chest),
    },
    {
      label: 'Readiness',
      value: `${overviewSeed.currentWeekSummary.currentReadiness}/100`,
      delta: `${overviewSeed.currentWeekSummary.currentReadinessZ.toFixed(1)} z-score`,
      status:
        overviewSeed.currentWeekSummary.currentReadinessZ <= -1 ? 'warning' : 'neutral',
      sparkline: overviewSeed.readinessDaily.slice(-window * 3),
    },
    {
      label: 'Adherence',
      value: `${Math.round(overviewSeed.adherence * 100)}%`,
      delta: 'Plan execution remains strong',
      status: 'positive',
      sparkline: [84, 86, 88, 89, 91, 92].slice(-window),
    },
  ];

  return {
    warnings,
    recommendations,
    programState,
    cards,
    e1rmSeries,
    weeklyLabels,
    volumeSeries: getRecentWindow(overviewSeed.weeklyVolumeLoad, window),
    srpeSeries: getRecentWindow(overviewSeed.weeklySrpeLoad, window),
    monotonySeries: getRecentWindow(overviewSeed.weeklyMonotony, window),
    strainSeries: getRecentWindow(overviewSeed.weeklyStrain, window),
    muscleSets: getRecentWindow(overviewSeed.weeklyMuscleHardSets, window),
    intensityHeatmap: getRecentWindow(overviewSeed.intensityZoneExposure, window),
    readinessSeries: overviewSeed.readinessDaily.slice(-window * 3),
    sameLoadDrift: getRecentWindow(overviewSeed.sameLoadDrift, Math.max(5, window)),
    movementBalance: overviewSeed.movementBalance,
  };
}
