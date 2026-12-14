import { useMemo, useState } from 'react';
import type { TimeRange } from '../App';
import {
  type ChartInsightPayload,
  DualSeriesChart,
  Heatmap,
  LineChart,
  ScatterPlot,
  StackedBarChart,
} from '../components/charts/Charts';
import { RecommendationPanel, WarningPanel } from '../components/panels/InspectorPanels';
import { MetricCard } from '../components/ui/MetricCard';
import { OrbitGauge } from '../components/ui/OrbitGauge';
import { SectionCard } from '../components/ui/SectionCard';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { useOverviewQuery } from '../hooks/useAppQueries';
import type { WarningEvent } from '../domain/engine';

type LensKey = 'all' | 'strength' | 'fatigue' | 'load' | 'balance';

const warningToTab: Record<string, string> = {
  W01_accumulated_fatigue_perf: 'drift',
  W03_monotony_strain_high: 'monotony',
  W08_program_imbalance_push_pull: 'balance_gauges',
  W10_deload_required: 'e1rm',
};

const warningLensMap: Record<string, LensKey> = {
  W01_accumulated_fatigue_perf: 'fatigue',
  W03_monotony_strain_high: 'fatigue',
  W08_program_imbalance_push_pull: 'balance',
  W10_deload_required: 'fatigue',
};

function getPanelClass(activeLens: LensKey, lenses: LensKey[]) {
  const isLensActive = activeLens === 'all' || lenses.includes(activeLens);
  return `dashboard-slot ${isLensActive ? 'dashboard-slot--active' : 'dashboard-slot--muted'}`;
}

export function OverviewPage({
  timeRange,
  focusLift,
}: {
  timeRange: TimeRange;
  focusLift: string;
}) {
  const [activeLens, setActiveLens] = useState<LensKey>('all');
  const [selectedWarningId, setSelectedWarningId] = useState<string | null>(null);
  const [chartInsight, setChartInsight] = useState<ChartInsightPayload | null>(null);
  const { data: model, isLoading, isError } = useOverviewQuery(timeRange, focusLift);

  const selectedWarning = useMemo(() => {
    if (!model) return null;
    const active = model.warnings.filter((w) => w.decision !== 'dismissed');
    return model.warnings.find((w) => w.id === selectedWarningId) ?? active[0] ?? null;
  }, [model, selectedWarningId]);

  const lineSeriesHighlight = useMemo(() => {
    if (!selectedWarning) return null;
    const ruleId = selectedWarning.ruleId ?? selectedWarning.id;
    if (ruleId === 'W01_accumulated_fatigue_perf' || ruleId === 'W10_deload_required') {
      return 'Присідання';
    }
    return null;
  }, [selectedWarning]);

  if (isLoading || !model) {
    return <div className="loading-panel">Завантажую аналітику...</div>;
  }

  if (isError) {
    return <div className="loading-panel loading-panel--error">Не вдалося завантажити overview data.</div>;
  }

  // Відхилені тренером попередження не рахуються і не формують заголовок
  const activeWarnings = model.warnings.filter((w) => w.decision !== 'dismissed');
  const criticalWarnings = activeWarnings.filter((w) => w.severity === 'critical').length;
  const highWarnings = activeWarnings.filter((w) => w.severity === 'high').length;
  const watchWarnings = activeWarnings.filter((w) => w.severity === 'watch').length;
  const selectedRuleId = selectedWarning ? (selectedWarning.ruleId ?? selectedWarning.id) : null;
  const headline = activeWarnings[0]
    ? `${activeWarnings[0].title}. Стан програми — ${model.cards[0]?.value ?? 'BUILD'}.`
    : `Стан програми — ${model.cards[0]?.value ?? 'BUILD'}. ${model.cards[0]?.delta ?? ''}`;

  const defaultTabId = selectedWarning ? (warningToTab[selectedRuleId ?? ''] ?? 'e1rm') : 'e1rm';

  const activeInsight = chartInsight ?? (selectedWarning
    ? {
        title: selectedWarning.title,
        value: selectedWarning.entityLabel,
        detail: selectedWarning.triggerSummary,
        tone:
          selectedWarning.severity === 'critical' ? 'violet'
          : selectedWarning.severity === 'high' ? 'olive'
          : selectedWarning.severity === 'warning' ? 'blue'
          : 'teal',
      }
    : {
        title: 'Операційний центр блоку',
        value: model.cards[0]?.value ?? 'BUILD',
        detail: model.cards[0]?.delta ?? 'Система відстежує тренд сили, втому і баланс навантаження.',
        tone: 'teal' as const,
      });

  function handleWarningSelect(warning: WarningEvent) {
    setSelectedWarningId(warning.id);
    setChartInsight(null);
    setActiveLens(warningLensMap[warning.ruleId ?? warning.id] ?? 'all');
  }

  const chartTabs: TabItem[] = [
    // ── СИЛА ────────────────────────────────────────────
    {
      id: 'e1rm',
      label: 'e1RM тренд',
      group: 'Сила',
      tone: (selectedRuleId === 'W01_accumulated_fatigue_perf' || selectedRuleId === 'W10_deload_required') ? 'critical' : 'neutral',
      content: (
        <LineChart
          labels={model.weeklyLabels}
          series={model.e1rmSeries}
          format={(v) => `${v.toFixed(0)} kg`}
          highlightSeriesKey={lineSeriesHighlight}
          onInsight={setChartInsight}
          onInsightClear={() => setChartInsight(null)}
        />
      ),
    },
    {
      id: 'intensity',
      label: 'Heatmap %e1RM',
      group: 'Сила',
      tone: 'neutral',
      content: (
        <Heatmap
          rows={model.intensityHeatmap}
          onInsight={setChartInsight}
          onInsightClear={() => setChartInsight(null)}
        />
      ),
    },
    {
      id: 'drift',
      label: 'Same-load drift',
      group: 'Сила',
      tone: selectedRuleId === 'W01_accumulated_fatigue_perf' ? 'warning' : 'neutral',
      content: (
        <ScatterPlot
          points={model.sameLoadDrift}
          onInsight={setChartInsight}
          onInsightClear={() => setChartInsight(null)}
        />
      ),
    },
    // ── ВТОМА ───────────────────────────────────────────
    {
      id: 'volume_srpe',
      label: 'Volume vs sRPE',
      group: 'Втома',
      tone: selectedRuleId === 'W03_monotony_strain_high' ? 'warning' : 'neutral',
      content: (
        <DualSeriesChart
          labels={model.weeklyLabels}
          primary={model.volumeSeries}
          primaryLabel="volume load"
          secondary={model.srpeSeries}
          secondaryLabel="sRPE load"
          highlightSeriesKey={selectedRuleId === 'W03_monotony_strain_high' ? 'sRPE load' : null}
          onInsight={setChartInsight}
          onInsightClear={() => setChartInsight(null)}
        />
      ),
    },
    {
      id: 'monotony',
      label: 'Monotony / strain',
      group: 'Втома',
      tone: selectedRuleId === 'W03_monotony_strain_high' ? 'critical' : 'neutral',
      content: (
        <DualSeriesChart
          labels={model.weeklyLabels}
          primary={model.monotonySeries}
          primaryLabel="monotony"
          secondary={model.strainSeries}
          secondaryLabel="strain"
          highlightSeriesKey={selectedRuleId === 'W03_monotony_strain_high' ? 'strain' : null}
          onInsight={setChartInsight}
          onInsightClear={() => setChartInsight(null)}
        />
      ),
    },
    // ── ОБ'ЄМ ───────────────────────────────────────────
    {
      id: 'volume_groups',
      label: 'Hard sets / група',
      group: "Об'єм",
      tone: 'neutral',
      content: (
        <StackedBarChart
          rows={model.muscleSets}
          onInsight={setChartInsight}
          onInsightClear={() => setChartInsight(null)}
        />
      ),
    },
    {
      id: 'balance_gauges',
      label: 'Баланс рухів',
      group: "Об'єм",
      tone: selectedRuleId === 'W08_program_imbalance_push_pull' ? 'warning' : 'neutral',
      content: (
        <div className="balance-gauge-grid">
          <OrbitGauge
            label="Push / Pull"
            progress={Math.min(model.movementBalance.pushPullRatio, 1)}
            tone="teal"
            value={model.movementBalance.pushPullRatio.toFixed(2)}
          />
          <OrbitGauge
            label="Squat / Hinge"
            progress={Math.min(model.movementBalance.squatHingeRatio / 1.5, 1)}
            tone="blue"
            value={model.movementBalance.squatHingeRatio.toFixed(2)}
          />
          <OrbitGauge
            label="Specificity"
            progress={model.movementBalance.specificityShare}
            tone="olive"
            value={`${Math.round(model.movementBalance.specificityShare * 100)}%`}
          />
        </div>
      ),
    },
    // ── ДІЇ ─────────────────────────────────────────────
    {
      id: 'recommendations',
      label: 'Рекомендації',
      group: 'Дії',
      badge: model.recommendations.length || undefined,
      tone: 'positive',
      content: <RecommendationPanel recommendations={model.recommendations} />,
    },
  ];

  return (
    <div className="page-grid">
      {/* ── Hero ── */}
      <SectionCard
        title="Операційний стан блоку"
        eyebrow="Live from API"
        tone={criticalWarnings > 0 ? 'critical' : highWarnings > 0 ? 'warning' : 'default'}
      >
        <div className="hero-panel">
          <div className="hero-panel__ambient" aria-hidden="true">
            <span className="hero-panel__orb hero-panel__orb--one" />
            <span className="hero-panel__orb hero-panel__orb--two" />
            <span className="hero-panel__scan" />
          </div>
          <div className="hero-panel__headline">
            <h3>{headline}</h3>
            <div className="hero-panel__signal-strip">
              <div className={`hero-signal ${criticalWarnings > 0 ? 'hero-signal--critical' : ''}`}>
                <span>Критичні</span>
                <strong>{criticalWarnings}</strong>
              </div>
              <div className={`hero-signal ${highWarnings > 0 ? 'hero-signal--warning' : ''}`}>
                <span>High</span>
                <strong>{highWarnings}</strong>
              </div>
              <div className="hero-signal">
                <span>Watch</span>
                <strong>{watchWarnings}</strong>
              </div>
              <div className="hero-signal">
                <span>Верх / низ</span>
                <strong>{model.movementBalance.upperLowerRatio.toFixed(2)}</strong>
              </div>
              <div className="hero-signal">
                <span>Specificity</span>
                <strong>{Math.round(model.movementBalance.specificityShare * 100)}%</strong>
              </div>
            </div>
          </div>
          <div className="hero-panel__stats">
            <OrbitGauge
              label="Push/Pull"
              progress={Math.min(model.movementBalance.pushPullRatio, 1)}
              tone="teal"
              value={model.movementBalance.pushPullRatio.toFixed(2)}
            />
            <OrbitGauge
              label="Squat/Hinge"
              progress={Math.min(model.movementBalance.squatHingeRatio / 1.5, 1)}
              tone="blue"
              value={model.movementBalance.squatHingeRatio.toFixed(2)}
            />
            <OrbitGauge
              label="Specificity"
              progress={model.movementBalance.specificityShare}
              tone="olive"
              value={`${Math.round(model.movementBalance.specificityShare * 100)}%`}
            />
          </div>
        </div>
      </SectionCard>

      {/* ── Metric cards ── */}
      <section className="metrics-grid">
        {model.cards.map((card, idx) => (
          <div
            className={[
              getPanelClass(activeLens, ['load']),
              criticalWarnings > 0 && idx === 0 ? 'dashboard-slot--critical' : '',
            ].filter(Boolean).join(' ')}
            key={card.label}
          >
            <MetricCard {...card} />
          </div>
        ))}
      </section>

      {/* ── Insight drawer ── */}
      <div className="insight-drawer">
        <div className={`insight-drawer__shell tone-${activeInsight.tone ?? 'teal'}`}>
          <div className="insight-drawer__header">
            <div>
              <p className="section-card__eyebrow">Insight drawer</p>
              <h3>{activeInsight.title}</h3>
            </div>
            <strong>{activeInsight.value}</strong>
          </div>
          <p className="insight-drawer__copy">{activeInsight.detail}</p>
          <div className="insight-drawer__chips">
            {(selectedWarning?.metrics ?? model.cards.slice(0, 3).map((c) => ({ label: c.label, value: c.value }))).map((m) => (
              <span className="insight-chip" key={m.label}>
                <span>{m.label}</span>
                <strong>{m.value}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── Main workbench ── */}
      <div className="overview-workbench">
        <aside className={`overview-workbench__rail ${getPanelClass(activeLens, ['fatigue'])}`}>
          <SectionCard
            title="Попередження"
            eyebrow="Rule engine"
            tone={criticalWarnings > 0 ? 'critical' : highWarnings > 0 ? 'warning' : 'default'}
            badge={criticalWarnings + highWarnings > 0 ? `${criticalWarnings + highWarnings}` : undefined}
          >
            <WarningPanel
              warnings={model.warnings}
              activeWarningId={selectedWarning?.id}
              onSelectWarning={handleWarningSelect}
            />
          </SectionCard>
        </aside>

        <div className="overview-workbench__main">
          <SectionCard
            title="Аналітика блоку"
            eyebrow="Робочий простір"
            tone={
              criticalWarnings > 0 && (defaultTabId === 'e1rm' || defaultTabId === 'drift') ? 'critical'
              : selectedRuleId === 'W03_monotony_strain_high' && (defaultTabId === 'monotony' || defaultTabId === 'volume_srpe') ? 'warning'
              : 'default'
            }
          >
            <Tabs
              key={`charts-${defaultTabId}`}
              ariaLabel="Аналітика блоку"
              defaultId={defaultTabId}
              items={chartTabs}
            />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
