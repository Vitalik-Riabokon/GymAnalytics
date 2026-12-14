import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { localIsoDate } from '../../log/ids';
import {
  dismissLastFinished,
  resumeFromServer,
  saveReadiness,
  startEmpty,
  startFromPrefill,
  useLogState,
} from '../../log/store';
import type { Bootstrap, PlannedSessionOption, Prefill } from '../../log/types';
import { ActiveSession } from './ActiveSession';
import { SyncBadge } from './SyncBadge';
import { fmt, fmtDate } from './format';
import './log.css';

const READINESS_ITEMS = [
  { key: 'sleepQuality', label: 'Сон', low: 'погано', high: 'чудово' },
  { key: 'energy', label: 'Енергія', low: 'виснажений', high: 'повний сил' },
  { key: 'soreness', label: "М'язи", low: 'сильно болять', high: 'нічого не болить' },
  { key: 'stress', label: 'Стрес', low: 'дуже високий', high: 'спокійно' },
  { key: 'motivation', label: 'Мотивація', low: 'нуль', high: 'рветься в бій' },
] as const;

const readinessFlagKey = (date: string) => `pa.log.readiness.${date}`;

function ReadinessCard({ onDone }: { onDone: () => void }) {
  const [values, setValues] = useState<Record<string, number | null>>({});
  const answered = Object.values(values).filter((value) => value !== null).length;
  const today = localIsoDate();

  const close = (save: boolean) => {
    if (save) saveReadiness(today, values);
    try {
      localStorage.setItem(readinessFlagKey(today), save ? 'saved' : 'skipped');
    } catch {
      // ignore
    }
    onDone();
  };

  return (
    <section className="lg-card lg-readiness">
      <header className="lg-card__head">
        <h2>Як ви сьогодні?</h2>
        <span className="lg-small lg-muted">5 дотиків · 1 = погано, 5 = добре</span>
      </header>
      {READINESS_ITEMS.map((item) => (
        <div key={item.key} className="lg-readiness__row">
          <div className="lg-readiness__label">
            <span>{item.label}</span>
            <span className="lg-small lg-muted">
              {values[item.key] === 1 ? item.low : values[item.key] === 5 ? item.high : ''}
            </span>
          </div>
          <div className="lg-scale" role="radiogroup" aria-label={item.label}>
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={values[item.key] === value}
                className={`lg-scale__btn${values[item.key] === value ? ' lg-scale__btn--active' : ''}`}
                onClick={() => setValues((prev) => ({ ...prev, [item.key]: value }))}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="lg-row lg-row--end">
        <button type="button" className="lg-btn lg-btn--ghost" onClick={() => close(false)}>
          Пропустити
        </button>
        <button type="button" className="lg-btn lg-btn--primary" disabled={answered === 0} onClick={() => close(true)}>
          Зберегти
        </button>
      </div>
    </section>
  );
}

function PlannedCard({ planned, busy, onStart }: { planned: PlannedSessionOption; busy: boolean; onStart: () => void }) {
  return (
    <button type="button" className="lg-card lg-planned" onClick={onStart} disabled={busy}>
      <div className="lg-planned__text">
        <span className="lg-small lg-muted">
          {planned.blockName} · тиждень {planned.weekIndex}
          {planned.done ? ' · повтор' : ''}
        </span>
        <strong>{planned.label}</strong>
        <span className="lg-small lg-muted">
          {planned.weekLabel} · за планом {fmtDate(planned.scheduledDate)}
        </span>
      </div>
      <div className="lg-planned__side">
        {planned.isDeload ? <span className="lg-pill lg-pill--calm">розвантаження</span> : null}
        <span className="lg-planned__go">{busy ? '…' : 'Почати'}</span>
      </div>
    </button>
  );
}

function StartScreen({ bootstrap, error }: { bootstrap: Bootstrap | undefined; error: boolean }) {
  const { lastFinished } = useLogState();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const today = localIsoDate();
  const [readinessHidden, setReadinessHidden] = useState(() => {
    try {
      return localStorage.getItem(readinessFlagKey(today)) !== null;
    } catch {
      return false;
    }
  });

  const showReadiness = bootstrap && !bootstrap.readinessDoneToday && !readinessHidden;

  const startPlanned = async (planned: PlannedSessionOption) => {
    setBusyId(planned.id);
    setStartError(null);
    try {
      const prefill = await apiFetch<Prefill>(`/api/log/planned/${planned.id}/prefill`);
      startFromPrefill(prefill);
    } catch {
      setStartError('Не вдалося завантажити план. Перевірте мережу або почніть вільне тренування.');
    } finally {
      setBusyId(null);
    }
  };

  const resume = async (id: string) => {
    if (!bootstrap) return;
    setBusyId(id);
    try {
      const server = await apiFetch<Parameters<typeof resumeFromServer>[0]>(`/api/log/sessions/${id}`);
      resumeFromServer(server, bootstrap.exercises);
    } catch {
      setStartError('Не вдалося відкрити незавершене тренування.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="lg-page">
      <header className="lg-topbar">
        <div className="lg-topbar__title">
          <h1>Тренування</h1>
          <span className="lg-small lg-muted">
            {new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}
          </span>
        </div>
        <SyncBadge />
      </header>

      <main className="lg-main">
        {lastFinished ? (
          <section className="lg-card lg-finished">
            <div>
              <strong>Збережено: {lastFinished.title}</strong>
              <p className="lg-small lg-muted">
                {lastFinished.sets} робочих підходів · {fmt(lastFinished.volumeKg)} кг
                {lastFinished.durationMin ? ` · ${lastFinished.durationMin} хв` : ''}
              </p>
            </div>
            <button
              type="button"
              className="lg-icon-btn"
              aria-label="Сховати"
              onClick={() => {
                dismissLastFinished();
                void queryClient.invalidateQueries({ queryKey: ['log-bootstrap'] });
              }}
            >
              ✕
            </button>
          </section>
        ) : null}

        {error && !bootstrap ? (
          <section className="lg-card lg-warn">
            Немає зв'язку з сервером. Можна почати вільне тренування — все збережеться на телефоні й
            відправиться, коли з'явиться мережа.
          </section>
        ) : null}

        {startError ? <section className="lg-card lg-warn">{startError}</section> : null}

        {bootstrap?.activeSessionId ? (
          <section className="lg-card lg-resume">
            <div>
              <strong>Є незавершене тренування</strong>
              <p className="lg-small lg-muted">Розпочате на цьому або іншому пристрої.</p>
            </div>
            <button
              type="button"
              className="lg-btn lg-btn--primary"
              disabled={busyId !== null}
              onClick={() => void resume(bootstrap.activeSessionId!)}
            >
              Продовжити
            </button>
          </section>
        ) : null}

        {showReadiness ? <ReadinessCard onDone={() => setReadinessHidden(true)} /> : null}

        <h2 className="lg-section-title">За планом</h2>
        {!bootstrap && !error ? <div className="lg-card lg-skeleton" aria-busy="true" /> : null}
        {bootstrap?.planned.length === 0 ? (
          <p className="lg-muted lg-small">Активного плану немає.</p>
        ) : null}
        {bootstrap?.planned.map((planned) => (
          <PlannedCard
            key={planned.id}
            planned={planned}
            busy={busyId === planned.id}
            onStart={() => void startPlanned(planned)}
          />
        ))}

        <button type="button" className="lg-btn lg-btn--dashed lg-btn--block" onClick={() => startEmpty()}>
          Вільне тренування
        </button>

        {bootstrap && bootstrap.recent.length > 0 ? (
          <>
            <h2 className="lg-section-title">Останні</h2>
            <ul className="lg-recent">
              {bootstrap.recent.map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.title ?? 'Тренування'}</strong>
                    <span className="lg-small lg-muted">{fmtDate(item.localDate)}</span>
                  </div>
                  <span className="lg-small lg-muted">
                    {item.workingSets} підх · {fmt(item.volumeKg)} кг
                    {item.sessionRpe !== null ? ` · sRPE ${fmt(item.sessionRpe)}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <Link to="/overview" className="lg-link">
          Аналітика →
        </Link>
      </main>
    </div>
  );
}

export function LogPage() {
  const { session, outbox } = useLogState();
  const query = useQuery({
    queryKey: ['log-bootstrap'],
    queryFn: () => apiFetch<Bootstrap>(`/api/log/bootstrap?today=${localIsoDate()}`),
    staleTime: 60_000,
    retry: 1,
  });

  // Коли черга відправлена (напр. після завершення тренування) — оновити план і "Останні"
  const pending = outbox.length;
  const hasSession = Boolean(session);
  const { refetch } = query;
  useEffect(() => {
    if (!hasSession && pending === 0) void refetch();
  }, [hasSession, pending, refetch]);

  // Перехід між стартовим екраном і тренуванням — завжди з початку сторінки
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [hasSession]);

  return session ? (
    <ActiveSession bootstrap={query.data} />
  ) : (
    <StartScreen bootstrap={query.data} error={query.isError} />
  );
}
