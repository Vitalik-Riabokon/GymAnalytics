import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { Badge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/SectionCard';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import {
  architectureLevels,
  chartRecommendations,
  coreVsOptional,
  databaseEntities,
  finalRecommendations,
  formulasTable,
  glossary,
  keyMetrics,
  periodizationModels,
  researchSources,
  researchSummary,
  roadmap,
  warningIndicators,
  type ResearchMetric,
  type ResearchSource,
} from '../domain/research/researchContent';

/*
 * Сторінка «Методологія»: дослідницька основа застосунку — чому рахуємо саме ці
 * метрики, за якими формулами, де їхні межі і на які джерела це спирається.
 * Контент статичний (src/domain/research/researchContent.ts), сервер не потрібен.
 */

type Tone = 'positive' | 'watch' | 'warning' | 'neutral';

const statusMeta: Record<ResearchMetric['status'], { label: string; tone: Tone }> = {
  core: { label: 'Ядро', tone: 'positive' },
  optional: { label: 'Додатково', tone: 'watch' },
  experimental: { label: 'Експериментально', tone: 'warning' },
};

const evidenceMeta: Record<(typeof periodizationModels)[number]['evidence'], { label: string; tone: Tone }> = {
  stronger: { label: 'Сильніші докази', tone: 'positive' },
  mixed: { label: 'Змішані докази', tone: 'watch' },
  'practice-heavy': { label: 'Переважно практика', tone: 'warning' },
};

const sourceTypeLabel: Record<ResearchSource['type'], string> = {
  'position-stand': 'Позиційна заява',
  consensus: 'Консенсус',
  'meta-analysis': 'Мета-аналіз',
  review: 'Огляд',
  study: 'Дослідження',
};

const sourceById = new Map(researchSources.map((source) => [source.id, source]));

function SourceLinks({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <div className="method-sources" aria-label="Джерела">
      {ids.map((id) => {
        const source = sourceById.get(id);
        if (!source) return null;
        return (
          <a
            key={id}
            className="method-source-chip"
            href={source.url}
            target="_blank"
            rel="noreferrer"
            title={`${source.title} (${source.originalTitle})`}
          >
            {id}
          </a>
        );
      })}
    </div>
  );
}

function Field({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="method-field">
      <dt>{label}</dt>
      <dd className={mono ? 'method-mono' : undefined}>{children}</dd>
    </div>
  );
}

function MetricCard({ metric }: { metric: ResearchMetric }) {
  const status = statusMeta[metric.status];
  return (
    <article className="method-card">
      <header className="method-card__head">
        <h3>{metric.name}</h3>
        <Badge tone={status.tone}>{status.label}</Badge>
      </header>
      <p className="method-card__kicker">{metric.category}</p>
      <p>{metric.definition}</p>
      <dl className="method-fields">
        <Field label="Формула" mono>
          {metric.formula}
        </Field>
        <Field label="Навіщо">{metric.purpose}</Field>
      </dl>
      <details className="method-more">
        <summary>Дані, межі, використання</summary>
        <dl className="method-fields">
          <Field label="Потрібні дані" mono>
            {metric.requiredData}
          </Field>
          <Field label="Обмеження">{metric.limits}</Field>
          <Field label="У застосунку">{metric.appUse}</Field>
          <Field label="Візуалізація">{metric.visualization}</Field>
        </dl>
      </details>
      <SourceLinks ids={metric.sources} />
    </article>
  );
}

function MetricsTab() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'all' | ResearchMetric['status']>('all');
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const filtered = useMemo(
    () =>
      keyMetrics.filter((metric) => {
        if (status !== 'all' && metric.status !== status) return false;
        if (!deferredQuery) return true;
        return `${metric.name} ${metric.category} ${metric.definition} ${metric.formula}`
          .toLowerCase()
          .includes(deferredQuery);
      }),
    [deferredQuery, status],
  );

  const statusFilters: { id: 'all' | ResearchMetric['status']; label: string }[] = [
    { id: 'all', label: 'Усі' },
    { id: 'core', label: 'Ядро' },
    { id: 'optional', label: 'Додатково' },
    { id: 'experimental', label: 'Експеримент' },
  ];

  return (
    <>
      <div className="method-toolbar">
        <input
          className="surface-input"
          type="search"
          placeholder="Пошук метрики або формули"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Пошук метрики"
        />
        <div className="method-filter" role="group" aria-label="Статус метрики">
          {statusFilters.map((filter) => (
            <button
              key={filter.id}
              type="button"
              className={`method-filter__btn${status === filter.id ? ' is-active' : ''}`}
              aria-pressed={status === filter.id}
              onClick={() => setStatus(filter.id)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      {filtered.length === 0 ? (
        <p className="method-empty">Нічого не знайдено.</p>
      ) : (
        <div className="method-grid">
          {filtered.map((metric) => (
            <MetricCard key={metric.name} metric={metric} />
          ))}
        </div>
      )}
    </>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="method-bullets">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function MethodologyPage() {
  const items: TabItem[] = [
    {
      id: 'summary',
      label: 'Висновки',
      content: (
        <div className="method-stack">
          <SectionCard title="Коротко про дослідження" eyebrow="Підсумок дослідження">
            <BulletList items={researchSummary} />
          </SectionCard>
          <SectionCard title="Практичні рекомендації" eyebrow="Що з цього випливає" tone="positive">
            <BulletList items={finalRecommendations} />
          </SectionCard>
          <SectionCard title="Як читати позначки" eyebrow="Легенда">
            <dl className="method-fields">
              <Field label="Ядро">Обов’язкова частина аналітики: на цьому будуються рішення.</Field>
              <Field label="Додатково">Корисний додатковий сигнал, але не основа рішень.</Field>
              <Field label="Експериментально">Слабка доказовість або потрібне спеціальне обладнання.</Field>
              <Field label="E / P / H">
                У каталозі метрик застосунку: підтверджено дослідженнями / практикою / евристика.
              </Field>
            </dl>
          </SectionCard>
          <SectionCard title="Скорочення й терміни" eyebrow="Словник" badge={String(glossary.length)}>
            <dl className="method-fields method-glossary">
              {glossary.map((item) => (
                <Field key={item.term} label={item.term}>
                  {item.meaning}
                </Field>
              ))}
            </dl>
          </SectionCard>
        </div>
      ),
    },
    {
      id: 'metrics',
      label: 'Метрики',
      badge: keyMetrics.length,
      content: <MetricsTab />,
    },
    {
      id: 'formulas',
      label: 'Формули',
      badge: formulasTable.length,
      content: (
        <div className="method-grid">
          {formulasTable.map((formula) => (
            <article className="method-card" key={formula.name}>
              <header className="method-card__head">
                <h3>{formula.name}</h3>
              </header>
              <p className="method-card__kicker">{formula.level}</p>
              <p className="method-formula">{formula.formula}</p>
              <dl className="method-fields">
                <Field label="Навіщо">{formula.use}</Field>
                <Field label="Застереження">{formula.caveat}</Field>
              </dl>
              <SourceLinks ids={formula.sources} />
            </article>
          ))}
        </div>
      ),
    },
    {
      id: 'periodization',
      label: 'Періодизація',
      badge: periodizationModels.length,
      content: (
        <div className="method-grid">
          {periodizationModels.map((model) => {
            const evidence = evidenceMeta[model.evidence];
            return (
              <article className="method-card" key={model.name}>
                <header className="method-card__head">
                  <h3>{model.name}</h3>
                  <Badge tone={evidence.tone}>{evidence.label}</Badge>
                </header>
                <p>{model.principle}</p>
                <dl className="method-fields">
                  <Field label="Плюси">{model.pros}</Field>
                  <Field label="Мінуси">{model.cons}</Field>
                  <Field label="Для кого">{model.bestFor}</Field>
                  <Field label="Що моніторити">{model.monitor}</Field>
                  <Field label="Тривожні сигнали">{model.riskSignals}</Field>
                </dl>
                <SourceLinks ids={model.sources} />
              </article>
            );
          })}
        </div>
      ),
    },
    {
      id: 'warnings',
      label: 'Попередження',
      badge: warningIndicators.length,
      content: (
        <div className="method-grid">
          {warningIndicators.map((indicator) => (
            <article className="method-card method-card--warning" key={indicator.signal}>
              <header className="method-card__head">
                <h3>{indicator.signal}</h3>
              </header>
              <p>{indicator.meaning}</p>
              <dl className="method-fields">
                <Field label="Логіка" mono>
                  {indicator.logic}
                </Field>
                <Field label="Застереження">{indicator.caveat}</Field>
              </dl>
            </article>
          ))}
        </div>
      ),
    },
    {
      id: 'charts',
      label: 'Графіки',
      badge: chartRecommendations.length,
      content: (
        <div className="method-grid">
          {chartRecommendations.map((chart) => (
            <article className="method-card" key={chart.chart}>
              <header className="method-card__head">
                <h3>{chart.chart}</h3>
              </header>
              <p className="method-question">{chart.question}</p>
              <dl className="method-fields">
                <Field label="Дані" mono>
                  {chart.inputs}
                </Field>
                <Field label="Навіщо">{chart.why}</Field>
              </dl>
            </article>
          ))}
        </div>
      ),
    },
    {
      id: 'architecture',
      label: 'Архітектура',
      content: (
        <div className="method-stack">
          <SectionCard title="Рівні аналізу" eyebrow="Від підходу до сезону">
            <ol className="method-levels">
              {architectureLevels.map((level) => (
                <li key={level.level} className="method-level">
                  <h3>{level.level}</h3>
                  <dl className="method-fields">
                    <Field label="Зберігаємо" mono>
                      {level.store}
                    </Field>
                    <Field label="Рахуємо">{level.calculations}</Field>
                    <Field label="Показуємо">{level.outputs}</Field>
                  </dl>
                </li>
              ))}
            </ol>
          </SectionCard>
          <SectionCard title="Сутності бази даних" eyebrow="Модель даних" badge={String(databaseEntities.length)}>
            <div className="method-grid">
              {databaseEntities.map((entity) => (
                <article className="method-card" key={entity.entity}>
                  <header className="method-card__head">
                    <h3>{entity.entity}</h3>
                    {entity.tables.length === 0 ? <Badge tone="warning">Ще немає</Badge> : null}
                  </header>
                  <p className="method-muted">{entity.fields}</p>
                  <p>{entity.reason}</p>
                  {entity.tables.length > 0 ? (
                    <p className="method-muted">
                      У застосунку: <span className="method-mono">{entity.tables.join(', ')}</span>
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          </SectionCard>
        </div>
      ),
    },
    {
      id: 'mvp',
      label: "MVP",
      content: (
        <div className="method-stack">
          <div className="method-grid">
            <SectionCard title="Ядро" eyebrow="Обов’язково" tone="positive" badge={String(coreVsOptional.core.length)}>
              <BulletList items={coreVsOptional.core} />
            </SectionCard>
            <SectionCard title="Додатково" eyebrow="Корисно, але не основа" tone="warning" badge={String(coreVsOptional.optional.length)}>
              <BulletList items={coreVsOptional.optional} />
            </SectionCard>
            <SectionCard
              title="Експериментально"
              eyebrow="Не для рішень"
              tone="critical"
              badge={String(coreVsOptional.experimental.length)}
            >
              <BulletList items={coreVsOptional.experimental} />
            </SectionCard>
          </div>
          <div className="method-grid">
            <SectionCard title="Що входить у MVP" eyebrow="Дорожня карта · зараз">
              <BulletList items={roadmap.mvp} />
            </SectionCard>
            <SectionCard title="Що далі" eyebrow="Дорожня карта · далі">
              <BulletList items={roadmap.next} />
            </SectionCard>
          </div>
        </div>
      ),
    },
    {
      id: 'sources',
      label: 'Джерела',
      badge: researchSources.length,
      content: (
        <ol className="method-source-list">
          {researchSources.map((source) => (
            <li key={source.id} id={`source-${source.id}`} className="method-card">
              <header className="method-card__head">
                <a href={source.url} target="_blank" rel="noreferrer" className="method-source-title">
                  {source.title}
                </a>
                <Badge tone="neutral">{sourceTypeLabel[source.type]}</Badge>
              </header>
              <p>{source.note}</p>
              <p className="method-muted">
                <span className="method-mono">{source.id}</span> · оригінал: <i lang="en">{source.originalTitle}</i>
              </p>
            </li>
          ))}
        </ol>
      ),
    },
  ];

  return (
    <div className="method-page">
      <p className="method-intro">
        Дослідницька основа застосунку: які метрики ми рахуємо і чому, за якими формулами, де їхні межі та на які
        джерела це спирається. Пороги в правилах — практичні евристики, а не абсолютна істина: їх можна змінити для
        кожного атлета у «Правилах».
      </p>
      <Tabs items={items} ariaLabel="Розділи методології" />
    </div>
  );
}
