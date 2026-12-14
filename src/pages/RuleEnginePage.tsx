import { useMemo } from 'react';
import { RuleTable, WarningPanel } from '../components/panels/InspectorPanels';
import { RuleOverrides } from '../components/panels/RuleOverrides';
import { SectionCard } from '../components/ui/SectionCard';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { type RuleHistoryResponse, useOverviewQuery, useRuleHistoryQuery, useRulesQuery } from '../hooks/useAppQueries';

export function RuleEnginePage() {
  const overview = useOverviewQuery('28d', 'all');
  const rules = useRulesQuery();
  const history = useRuleHistoryQuery();

  const ruleStats = useMemo(() => {
    if (!rules.data) {
      return { total: 0, byCategory: [] as { key: string; count: number }[] };
    }
    const counts = new Map<string, number>();
    rules.data.rules.forEach((rule) => {
      const cat = rule.id.startsWith('W') ? 'Warnings' : rule.id.startsWith('P') ? 'Programming' : 'Other';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    });
    return {
      total: rules.data.rules.length,
      byCategory: Array.from(counts.entries()).map(([key, count]) => ({ key, count })),
    };
  }, [rules.data]);

  if (overview.isLoading || rules.isLoading || !overview.data || !rules.data) {
    return <div className="loading-panel">Завантажую rule engine...</div>;
  }

  if (overview.isError || rules.isError) {
    return <div className="loading-panel loading-panel--error">Не вдалося завантажити правила.</div>;
  }

  const allWarnings = overview.data.warnings;
  const activeWarnings = allWarnings.filter((w) => w.decision !== 'dismissed');
  const customRules = rules.data.rules.filter((r) => r.override).length;
  const criticalCount = activeWarnings.filter((w) => w.severity === 'critical').length;
  const highCount = activeWarnings.filter((w) => w.severity === 'high').length;

  const items: TabItem[] = [
    {
      id: 'active',
      label: 'Активні попередження',
      badge: activeWarnings.length,
      tone: criticalCount > 0 ? 'critical' : highCount > 0 ? 'warning' : 'neutral',
      content: <WarningPanel warnings={allWarnings} />,
    },
    {
      id: 'history',
      label: 'Історія рішень',
      badge: history.data?.states.length || undefined,
      tone: 'neutral',
      content: history.data ? (
        <RuleHistory history={history.data} />
      ) : (
        <div className="loading-panel">Завантажую історію...</div>
      ),
    },
    {
      id: 'thresholds',
      label: 'Пороги атлета',
      badge: customRules || undefined,
      tone: 'neutral',
      content: <RuleOverrides rules={rules.data.rules} />,
    },
    {
      id: 'catalog',
      label: 'Каталог правил',
      badge: ruleStats.total,
      tone: 'neutral',
      content: <RuleTable rules={rules.data.rules} />,
    },
    {
      id: 'distribution',
      label: 'Розподіл',
      tone: 'positive',
      content: (
        <div className="detail-grid">
          {ruleStats.byCategory.map((cat) => (
            <article className="detail-card" key={cat.key}>
              <span className="detail-card__label">{cat.key}</span>
              <strong>{cat.count}</strong>
            </article>
          ))}
          <article className="detail-card">
            <span className="detail-card__label">Активні зараз</span>
            <strong>{activeWarnings.length} / {ruleStats.total}</strong>
          </article>
        </div>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <SectionCard
        title="Rule engine"
        eyebrow="Compiled rules + active output"
        tone={criticalCount > 0 ? 'critical' : highCount > 0 ? 'warning' : 'default'}
        badge={activeWarnings.length > 0 ? String(activeWarnings.length) : undefined}
      >
        <Tabs items={items} ariaLabel="Rule engine views" defaultId="active" />
      </SectionCard>
    </div>
  );
}

const shortDate = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '');

const sourceLabel: Record<string, string> = {
  rule: 'за правилом',
  plan: 'за планом',
  default: 'за замовчуванням',
};

/** Тиждень за тижнем: стан програми, чому, які правила спрацювали; нижче — життєвий цикл подій. */
function RuleHistory({ history }: { history: RuleHistoryResponse }) {
  return (
    <div className="rule-history">
      <ol className="rule-history__weeks">
        {[...history.states].reverse().map((week) => (
          <li className="rule-history__week" key={week.weekStart}>
            <span className="rule-history__date">{shortDate(week.weekStart)}</span>
            <span className={`rule-history__state rule-history__state--${week.state.toLowerCase()}`}>
              {week.state}
            </span>
            <div className="rule-history__body">
              <strong>{week.reason}</strong>
              <span>
                {sourceLabel[week.source]}
                {week.firedRules.length > 0 ? ` · спрацювали: ${week.firedRules.join(', ')}` : ' · правила не спрацювали'}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <h4 className="rule-history__heading">Події</h4>
      <ul className="rule-history__events">
        {history.events.map((event) => (
          <li className={`rule-history__event rule-history__event--${event.status}`} key={event.id}>
            <div className="rule-history__event-head">
              <span className={`rule-history__kind rule-history__kind--${event.severity ?? 'rec'}`}>
                {event.kind === 'warning' ? event.severity : 'рекомендація'}
              </span>
              <strong>{event.title}</strong>
              {event.decision ? (
                <span className={`decision-bar__status decision-bar__status--${event.decision}`}>
                  {event.decision === 'accepted' ? 'прийнято' : 'відхилено'}
                </span>
              ) : null}
              <span className="rule-history__span">
                {shortDate(event.openedOn)} → {event.resolvedOn ? shortDate(event.resolvedOn) : 'відкрита'}
              </span>
            </div>
            <p>{event.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
