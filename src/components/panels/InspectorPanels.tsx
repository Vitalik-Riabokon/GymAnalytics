import type { RecommendationItem, WarningEvent } from '../../domain/engine';
import type { EvidenceBasis } from '../../domain/contracts';
import { useEventDecision } from '../../hooks/useAppQueries';
import { Badge } from '../ui/Badge';

type Decision = 'accepted' | 'dismissed' | null | undefined;

/**
 * Рішення тренера щодо події: прийняти / відхилити / скасувати.
 * Відхилене попередження перестає впливати на стан програми (сервер одразу перераховує).
 */
function DecisionBar({ kind, id, decision }: { kind: 'warning' | 'recommendation'; id: string; decision: Decision }) {
  const mutation = useEventDecision();
  const pending = mutation.isPending;
  const decide = (next: 'accepted' | 'dismissed' | null) => mutation.mutate({ kind, id, decision: next });
  const acceptedLabel = kind === 'warning' ? 'Взято до уваги' : 'Прийнято';

  return (
    <div className="decision-bar" onClick={(event) => event.stopPropagation()}>
      {decision ? (
        <>
          <span className={`decision-bar__status decision-bar__status--${decision}`}>
            {decision === 'accepted' ? acceptedLabel : 'Відхилено'}
          </span>
          <button type="button" className="decision-btn decision-btn--ghost" disabled={pending} onClick={() => decide(null)}>
            {decision === 'dismissed' ? 'Повернути' : 'Скасувати'}
          </button>
        </>
      ) : (
        <>
          <button type="button" className="decision-btn decision-btn--primary" disabled={pending} onClick={() => decide('accepted')}>
            Прийняти
          </button>
          <button type="button" className="decision-btn decision-btn--ghost" disabled={pending} onClick={() => decide('dismissed')}>
            Відхилити
          </button>
        </>
      )}
      {mutation.isError ? <span className="decision-bar__error">Не вдалося зберегти, спробуйте ще раз</span> : null}
    </div>
  );
}

export function WarningPanel({
  warnings,
  activeWarningId,
  onSelectWarning,
}: {
  warnings: WarningEvent[];
  activeWarningId?: string | null;
  onSelectWarning?: (warning: WarningEvent) => void;
}) {
  const active = warnings.filter((w) => w.decision !== 'dismissed');
  const dismissed = warnings.filter((w) => w.decision === 'dismissed');

  const renderWarning = (warning: WarningEvent) => (
    <article
      className={[
        'warning-item',
        `warning-item--${warning.severity}`,
        activeWarningId === warning.id ? 'is-active' : '',
        warning.decision ? `is-${warning.decision}` : '',
      ].filter(Boolean).join(' ')}
      key={warning.id}
      onMouseEnter={() => onSelectWarning?.(warning)}
      onClick={() => onSelectWarning?.(warning)}
    >
      <div className="warning-item__topline">
        <Badge tone={warning.severity} basis={warning.basis}>
          {severityLabels[warning.severity]}
        </Badge>
        <span className="warning-item__entity">{warning.entityLabel}</span>
      </div>
      <h3>{warning.title}</h3>
      <p>{warning.triggerSummary}</p>
      <ul className="compact-list">
        {warning.metrics.map((metric) => (
          <li key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
          </li>
        ))}
      </ul>
      <p className="warning-item__action">{warning.recommendedAction}</p>
      <DecisionBar kind="warning" id={warning.id} decision={warning.decision} />
    </article>
  );

  return (
    <div className="warning-stack">
      {active.length === 0 ? (
        <p className="warning-stack__empty">
          {dismissed.length > 0
            ? 'Активних попереджень немає: решту ви відхилили, і вони не впливають на стан програми.'
            : 'Відкритих попереджень немає: жодне правило не спрацювало на останньому оціненому тижні.'}{' '}
          Що й коли спрацьовувало раніше — у вкладці «Історія рішень» розділу «Правила».
        </p>
      ) : (
        active.map(renderWarning)
      )}
      {dismissed.length > 0 ? (
        <details className="decision-dismissed">
          <summary>Відхилені ({dismissed.length})</summary>
          <div className="warning-stack">{dismissed.map(renderWarning)}</div>
        </details>
      ) : null}
    </div>
  );
}

export function RecommendationPanel({
  recommendations,
}: {
  recommendations: RecommendationItem[];
}) {
  const active = recommendations.filter((r) => r.decision !== 'dismissed');
  const dismissed = recommendations.filter((r) => r.decision === 'dismissed');

  const renderRecommendation = (recommendation: RecommendationItem) => (
    <article
      className={recommendation.decision ? `recommendation-card is-${recommendation.decision}` : 'recommendation-card'}
      key={recommendation.id}
    >
      <div className="recommendation-card__meta">
        <Badge basis={recommendation.basis} tone="positive">
          P{recommendation.priority}
        </Badge>
        <span>{scopeLabels[recommendation.scope]}</span>
      </div>
      <h3>{recommendation.title}</h3>
      <p>{recommendation.actionSummary}</p>
      <p className="recommendation-card__impact">{recommendation.predictedImpact}</p>
      <DecisionBar kind="recommendation" id={recommendation.id} decision={recommendation.decision} />
    </article>
  );

  return (
    <div className="recommendation-stack">
      {active.length === 0 ? (
        <p className="warning-stack__empty">Відкритих рекомендацій немає.</p>
      ) : (
        active.map(renderRecommendation)
      )}
      {dismissed.length > 0 ? (
        <details className="decision-dismissed">
          <summary>Відхилені ({dismissed.length})</summary>
          <div className="recommendation-stack">{dismissed.map(renderRecommendation)}</div>
        </details>
      ) : null}
    </div>
  );
}

export function RuleTable({
  rules,
}: {
  rules: {
    id: string;
    category: string;
    title_uk: string;
    basis: EvidenceBasis;
    severity: string;
    base_confidence: string;
    required_inputs: string[];
    priority: number;
    cooldown_hours: number;
    enabled?: boolean;
    override?: { applied: string[] } | null;
  }[];
}) {
  return (
    <div className="table-shell">
      <table className="data-table">
        <thead>
          <tr>
            <th>Rule</th>
            <th>Основа</th>
            <th>Серйозність</th>
            <th>Вхідні дані</th>
            <th>Пріоритет</th>
            <th>Повторна пауза</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => (
            <tr key={rule.id}>
              <td>
                <strong>{rule.id}</strong>
                <div className="table-subcopy">
                  {rule.title_uk}
                  {rule.enabled === false ? ' · вимкнено для атлета' : ''}
                  {rule.override?.applied.length ? ' · персональні пороги' : ''}
                </div>
              </td>
              <td>{basisShort[rule.basis]}</td>
              <td>{rule.severity}</td>
              <td>{rule.required_inputs.join(', ')}</td>
              <td>{rule.priority}</td>
              <td>{rule.cooldown_hours}h</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TaxonomyTable({
  exercises,
}: {
  exercises: {
    key: string;
    name_uk: string;
    family_key: string;
    compare_scope: string;
    load_model: string;
    basis: EvidenceBasis;
    muscles: { muscleKey: string; coeff: number }[];
    patterns: { patternKey: string; coeff: number }[];
  }[];
}) {
  return (
    <div className="table-shell">
      <table className="data-table">
        <thead>
          <tr>
            <th>Вправа</th>
            <th>Сімейство</th>
            <th>Модель навантаження</th>
            <th>Рівень порівняння</th>
            <th>М’язи</th>
            <th>Патерни</th>
          </tr>
        </thead>
        <tbody>
          {exercises.map((exercise) => (
            <tr key={exercise.key}>
              <td>
                <strong>{exercise.name_uk}</strong>
                <div className="table-subcopy">{basisShort[exercise.basis]}</div>
              </td>
              <td>{exercise.family_key}</td>
              <td>{exercise.load_model}</td>
              <td>{exercise.compare_scope}</td>
              <td>
                {exercise.muscles
                  .map((muscle) => `${muscle.muscleKey} ${muscle.coeff.toFixed(2)}`)
                  .join(', ')}
              </td>
              <td>
                {exercise.patterns
                  .map((pattern) => `${pattern.patternKey} ${pattern.coeff.toFixed(2)}`)
                  .join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const basisShort: Record<EvidenceBasis, string> = {
  evidence_backed: '[E]',
  practice_backed: '[P]',
  heuristic_only: '[H]',
};

const scopeLabels = {
  next_session: 'наступна сесія',
  next_week: 'наступний тиждень',
  block: 'блок',
};

const severityLabels = {
  watch: 'спостерігати',
  warning: 'увага',
  high: 'ризик',
  critical: 'критично',
};
