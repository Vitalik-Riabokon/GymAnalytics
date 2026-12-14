import { Badge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/SectionCard';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { useOverviewQuery, useProgramDraftQuery } from '../hooks/useAppQueries';

const stateLabels = {
  BUILD: 'BUILD',
  HOLD: 'HOLD',
  PIVOT: 'PIVOT',
  DELOAD: 'DELOAD',
};

interface ProgramDay {
  day: string;
  label: string;
  stress: string;
  delta?: string | null;
  exercises: string[];
}

function SessionList({ days, showDelta }: { days: ProgramDay[]; showDelta?: boolean }) {
  return (
    <div className="session-list">
      {days.map((day) => (
        <article className={`session-card session-card--${day.stress}`} key={day.day}>
          <div className="session-card__header">
            <strong>{day.day}</strong>
            <span>{day.label}</span>
          </div>
          {showDelta && day.delta ? <p className="session-card__delta">{day.delta}</p> : null}
          <ul className="surface-list">
            {day.exercises.map((exercise) => (
              <li key={exercise}>{exercise}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}

export function ProgramBuilderPage({ focusLift }: { focusLift: string }) {
  const overview = useOverviewQuery('28d', focusLift);
  const draft = useProgramDraftQuery();

  if (overview.isLoading || draft.isLoading || !overview.data || !draft.data) {
    return <div className="loading-panel">Формую стан побудови програми з API...</div>;
  }

  if (overview.isError || draft.isError) {
    return <div className="loading-panel loading-panel--error">Не вдалося зібрати драфт програми.</div>;
  }

  const programState = overview.data.cards[0]?.value as keyof typeof stateLabels | undefined;
  const stateTone = programState === 'DELOAD' ? 'critical' : programState === 'HOLD' ? 'warning' : 'positive';
  const sectionTone = programState === 'DELOAD' ? 'critical' : programState === 'HOLD' ? 'warning' : 'default';

  const compareView = (
    <div className="split-layout">
      <div>
        <h3 className="panel-title">Поточний</h3>
        <SessionList days={draft.data.current} />
      </div>
      <div>
        <h3 className="panel-title">Запропонований</h3>
        <SessionList days={draft.data.next} showDelta />
      </div>
    </div>
  );

  const items: TabItem[] = [
    {
      id: 'compare',
      label: 'Поточний vs драфт',
      tone: 'neutral',
      content: compareView,
    },
    {
      id: 'current',
      label: 'Поточний тиждень',
      tone: 'neutral',
      content: <SessionList days={draft.data.current} />,
    },
    {
      id: 'draft',
      label: 'Запропонований',
      badge: draft.data.next.length,
      tone: programState === 'DELOAD' ? 'critical' : 'positive',
      content: <SessionList days={draft.data.next} showDelta />,
    },
    {
      id: 'state',
      label: 'Стан builder-а',
      tone: 'neutral',
      content: (
        <div className="detail-grid">
          <article className="detail-card">
            <span className="detail-card__label">Фокусний ліфт</span>
            <strong>{focusLift === 'all' ? 'Усі основні ліфти' : focusLift.replaceAll('_', ' ')}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Головний рушій</span>
            <strong>%e1RM + target RIR + warning state з API</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Розв'язання конфліктів</span>
            <strong>safety-first, далі вищий пріоритет</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Вихід builder-а</span>
            <strong>лише драфт, без автоматичного застосування</strong>
          </article>
        </div>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <SectionCard
        title="Драфт наступного тижня"
        eyebrow="Program Generation Engine"
        tone={sectionTone}
        badge={programState ? stateLabels[programState] : undefined}
        action={
          <Badge tone={stateTone}>
            {programState ? stateLabels[programState] : '—'}
          </Badge>
        }
      >
        <Tabs items={items} ariaLabel="Builder views" defaultId="compare" />
      </SectionCard>
    </div>
  );
}
