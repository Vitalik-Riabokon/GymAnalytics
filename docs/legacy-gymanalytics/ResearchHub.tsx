import type { ReactNode } from 'react';
import {
  architectureLevels,
  chartRecommendations,
  coreVsOptional,
  databaseEntities,
  finalRecommendations,
  formulasTable,
  keyMetrics,
  periodizationModels,
  researchSources,
  researchSummary,
  roadmap,
  warningIndicators,
} from '../../src/domain/research/researchContent';

function ResearchHub() {
  return (
    <section className="research-shell">
      <ResearchSection
        eyebrow="Research Summary"
        title="Research OS"
        subtitle="Research-backed analytics layer for strength programming, monitoring and warning logic"
      >
        <div className="research-summary-grid">
          {researchSummary.map((item) => (
            <article className="research-note-card" key={item}>
              <p>{item}</p>
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Key Metrics Table"
        title="Core Metrics"
        subtitle="Метрики, які мають найбільший сенс для силового сайту"
      >
        <div className="research-table-wrap">
          <table className="research-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Category</th>
                <th>Definition / Purpose</th>
                <th>Formula</th>
                <th>Data</th>
                <th>Limits</th>
                <th>App Use / Viz</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {keyMetrics.map((metric) => (
                <tr key={metric.name}>
                  <td>
                    <strong>{metric.name}</strong>
                    <SourceList ids={metric.sources} />
                  </td>
                  <td>{metric.category}</td>
                  <td>
                    <strong>{metric.definition}</strong>
                    <span>{metric.purpose}</span>
                  </td>
                  <td>{metric.formula}</td>
                  <td>{metric.requiredData}</td>
                  <td>{metric.limits}</td>
                  <td>
                    <strong>{metric.appUse}</strong>
                    <span>{metric.visualization}</span>
                  </td>
                  <td>
                    <StatusPill value={metric.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ResearchSection>

      <ResearchSection eyebrow="Formulas Table" title="Formula Stack" subtitle="Формули, які варто тримати в analytics engine">
        <div className="research-card-grid research-card-grid-3">
          {formulasTable.map((item) => (
            <article className="research-card" key={item.name}>
              <span>{item.level}</span>
              <strong>{item.name}</strong>
              <code>{item.formula}</code>
              <p>{item.use}</p>
              <small>{item.caveat}</small>
              <SourceList ids={item.sources} />
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Periodization Models Comparison"
        title="Programming Models"
        subtitle="Що моніторити, які моделі сильніші, де входять у зону ризику"
      >
        <div className="research-card-grid research-card-grid-2">
          {periodizationModels.map((item) => (
            <article className="research-model-card" key={item.name}>
              <div className="research-model-top">
                <strong>{item.name}</strong>
                <EvidencePill value={item.evidence} />
              </div>
              <p><b>Principle:</b> {item.principle}</p>
              <p><b>Pros:</b> {item.pros}</p>
              <p><b>Cons:</b> {item.cons}</p>
              <p><b>Monitor:</b> {item.monitor}</p>
              <p><b>Risk signals:</b> {item.riskSignals}</p>
              <p><b>Best for:</b> {item.bestFor}</p>
              <SourceList ids={item.sources} />
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Suggested App Architecture for Analytics"
        title="Analytics Logic"
        subtitle="Що зберігати і що рахувати на кожному рівні"
      >
        <div className="research-card-grid research-card-grid-3">
          {architectureLevels.map((item) => (
            <article className="research-card" key={item.level}>
              <span>{item.level}</span>
              <strong>Store</strong>
              <p>{item.store}</p>
              <strong>Calculations</strong>
              <p>{item.calculations}</p>
              <strong>Outputs</strong>
              <p>{item.outputs}</p>
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Suggested Database Entities"
        title="Database Entities"
        subtitle="Сутності і поля, які реально потрібні для системи"
      >
        <div className="research-card-grid research-card-grid-2">
          {databaseEntities.map((item) => (
            <article className="research-card" key={item.entity}>
              <span>{item.entity}</span>
              <strong>Fields</strong>
              <p>{item.fields}</p>
              <strong>Reason</strong>
              <p>{item.reason}</p>
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Warning Indicators"
        title="Warning System"
        subtitle="Комбінації сигналів, які варто реалізувати як heuristics layer"
      >
        <div className="research-card-grid research-card-grid-2">
          {warningIndicators.map((item) => (
            <article className="research-warning-card" key={item.signal}>
              <strong>{item.signal}</strong>
              <p><b>Logic:</b> {item.logic}</p>
              <p><b>Meaning:</b> {item.meaning}</p>
              <p><b>Caveat:</b> {item.caveat}</p>
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Recommended Charts and Dashboards"
        title="UI Blocks"
        subtitle="Які графіки і dashboard blocks реально потрібні"
      >
        <div className="research-card-grid research-card-grid-2">
          {chartRecommendations.map((item) => (
            <article className="research-card" key={item.chart}>
              <span>{item.chart}</span>
              <strong>{item.question}</strong>
              <p><b>Inputs:</b> {item.inputs}</p>
              <p>{item.why}</p>
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection
        eyebrow="Core Analytics vs Optional Analytics"
        title="Implementation Priority"
        subtitle="Що має бути ядром, а що краще винести в optional або experimental"
      >
        <div className="research-card-grid research-card-grid-3">
          <PriorityCard title="Core Analytics" items={coreVsOptional.core} tone="core" />
          <PriorityCard title="Optional Analytics" items={coreVsOptional.optional} tone="optional" />
          <PriorityCard title="Experimental" items={coreVsOptional.experimental} tone="experimental" />
        </div>
      </ResearchSection>

      <ResearchSection eyebrow="MVP vs Later Versions" title="Roadmap" subtitle="Що робити в MVP, а що відкладати на v2/v3">
        <div className="research-card-grid research-card-grid-2">
          <PriorityCard title="MVP" items={roadmap.mvp} tone="core" />
          <PriorityCard title="Next Versions" items={roadmap.next} tone="optional" />
        </div>
      </ResearchSection>

      <ResearchSection eyebrow="Final Practical Recommendations" title="Design Rules" subtitle="Підсумок системних принципів">
        <div className="research-summary-grid">
          {finalRecommendations.map((item) => (
            <article className="research-note-card" key={item}>
              <p>{item}</p>
            </article>
          ))}
        </div>
      </ResearchSection>

      <ResearchSection eyebrow="Sources" title="Evidence Base" subtitle="Primary sources and high-value syntheses">
        <div className="research-card-grid research-card-grid-2">
          {researchSources.map((source) => (
            <article className="research-source-card" key={source.id}>
              <div className="research-model-top">
                <strong>{source.title}</strong>
                <span className="research-source-type">{source.type}</span>
              </div>
              <p>{source.note}</p>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.url}
              </a>
            </article>
          ))}
        </div>
      </ResearchSection>
    </section>
  );
}

function ResearchSection({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section className="research-section panel-shell">
      <div className="panel-head research-head">
        <div className="research-kicker">{eyebrow}</div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

function SourceList({ ids }: { ids: string[] }) {
  return (
    <div className="research-source-inline">
      {ids.map((id) => (
        <a key={id} href={researchSources.find((source) => source.id === id)?.url} target="_blank" rel="noreferrer">
          {id}
        </a>
      ))}
    </div>
  );
}

function StatusPill({ value }: { value: 'core' | 'optional' | 'experimental' }) {
  return <span className={`research-status research-status-${value}`}>{value}</span>;
}

function EvidencePill({ value }: { value: 'stronger' | 'mixed' | 'practice-heavy' }) {
  return <span className={`research-status research-evidence-${value}`}>{value}</span>;
}

function PriorityCard({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: 'core' | 'optional' | 'experimental';
}) {
  return (
    <article className={`research-priority-card research-priority-${tone}`}>
      <strong>{title}</strong>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </article>
  );
}

export default ResearchHub;
