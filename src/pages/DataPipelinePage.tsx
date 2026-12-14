import { Badge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/SectionCard';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { usePipelineQuery } from '../hooks/useAppQueries';

export function DataPipelinePage() {
  const pipeline = usePipelineQuery();

  if (pipeline.isLoading || !pipeline.data) {
    return <div className="loading-panel">Завантажую специфікацію пайплайна...</div>;
  }

  if (pipeline.isError) {
    return <div className="loading-panel loading-panel--error">Не вдалося завантажити пайплайн.</div>;
  }

  const cadenceItems: TabItem[] = pipeline.data.cadences.map((stage) => ({
    id: stage.cadence,
    label: stage.cadence,
    badge: stage.metrics.length,
    tone: 'neutral',
    content: (
      <article className="detail-card detail-card--bleed">
        <div className="detail-card__topline">
          <strong>{stage.cadence}</strong>
          <Badge basis={stage.basis} tone="positive">
            {stage.basis.replaceAll('_', ' ')}
          </Badge>
        </div>
        <ul className="surface-list">
          {stage.metrics.map((metric) => (
            <li key={metric}>{metric}</li>
          ))}
        </ul>
      </article>
    ),
  }));

  const schemaItems: TabItem[] = pipeline.data.schemaSections.map((section) => ({
    id: section.title,
    label: section.title,
    tone: 'neutral',
    content: (
      <pre className="code-block">
        <code>{section.code}</code>
      </pre>
    ),
  }));

  const masterItems: TabItem[] = [
    {
      id: 'cadences',
      label: 'Каденції',
      badge: pipeline.data.cadences.length,
      tone: 'positive',
      content: (
        <Tabs
          items={cadenceItems}
          ariaLabel="Cadence stages"
          defaultId={pipeline.data.cadences[0]?.cadence}
        />
      ),
    },
    {
      id: 'schema',
      label: 'PostgreSQL schema',
      badge: pipeline.data.schemaSections.length,
      tone: 'neutral',
      content: schemaItems.length > 0 ? (
        <Tabs
          items={schemaItems}
          ariaLabel="Schema sections"
          defaultId={schemaItems[0]?.id}
        />
      ) : (
        <p>Немає секцій schema.</p>
      ),
    },
    {
      id: 'overview',
      label: 'Огляд',
      tone: 'neutral',
      content: (
        <div className="detail-grid">
          <article className="detail-card">
            <span className="detail-card__label">Каденцій</span>
            <strong>{pipeline.data.cadences.length}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Метрик усього</span>
            <strong>{pipeline.data.cadences.reduce((acc, s) => acc + s.metrics.length, 0)}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Schema-секцій</span>
            <strong>{pipeline.data.schemaSections.length}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Стек</span>
            <strong>Fastify · Postgres · Drizzle-style schema</strong>
          </article>
        </div>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <SectionCard
        title="Data pipeline"
        eyebrow="Cadences + schema + contracts"
        badge={String(pipeline.data.cadences.length)}
      >
        <Tabs items={masterItems} ariaLabel="Pipeline views" defaultId="cadences" />
      </SectionCard>
    </div>
  );
}
