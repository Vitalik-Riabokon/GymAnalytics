import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/client';
import {
  abandonSession,
  addExercise,
  addSet,
  adjustRest,
  completeSet,
  estimateE1rm,
  finishSession,
  removeExercise,
  removeSet,
  stopRest,
  uncompleteSet,
  updateSet,
  useLogState,
} from '../../log/store';
import type { Bootstrap, ExerciseOption, HistoryEntry, LocalExercise, LocalSet } from '../../log/types';
import { EffortSheet, ExercisePicker, FinishSheet, SetMenuSheet } from './Sheets';
import { fmt, fmtDuration, parseNumber, roleLabel, summarizeHistory, summarizePlan } from './format';
import { SyncBadge } from './SyncBadge';

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Екран не гасне, поки йде тренування (де браузер це підтримує). */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const request = async () => {
      try {
        sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) void sentinel.release();
      } catch {
        // недоступно (http, батарея) — працюємо без цього
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };

    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release();
    };
  }, [active]);
}

function NumberStepper({
  value,
  step,
  min = 0,
  decimals,
  label,
  unit,
  disabled,
  onChange,
}: {
  value: number;
  step: number;
  min?: number;
  decimals: boolean;
  label: string;
  unit: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const parsed = parseNumber(draft);
    if (parsed !== null) onChange(Math.max(min, decimals ? Math.round(parsed * 100) / 100 : Math.round(parsed)));
    setDraft(null);
  };

  return (
    <div className={`lg-stepper${disabled ? ' lg-stepper--disabled' : ''}`}>
      <button
        type="button"
        className="lg-stepper__btn"
        aria-label={`${label}: мінус ${fmt(step)}`}
        disabled={disabled}
        onClick={() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}
      >
        −
      </button>
      <label className="lg-stepper__field">
        <input
          inputMode={decimals ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          aria-label={label}
          disabled={disabled}
          value={draft ?? fmt(value)}
          onFocus={(event) => {
            setDraft(fmt(value));
            event.target.select();
          }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
          }}
        />
        <span className="lg-stepper__unit">{unit}</span>
      </label>
      <button
        type="button"
        className="lg-stepper__btn"
        aria-label={`${label}: плюс ${fmt(step)}`}
        disabled={disabled}
        onClick={() => onChange(Math.round((value + step) * 100) / 100)}
      >
        +
      </button>
    </div>
  );
}

function SetRow({
  exercise,
  set,
  isNext,
  loadStep,
  onCheck,
  onMenu,
}: {
  exercise: LocalExercise;
  set: LocalSet;
  isNext: boolean;
  loadStep: number;
  onCheck: () => void;
  onMenu: () => void;
}) {
  const t = set.target;
  const effort = set.rpe !== null ? `@${fmt(set.rpe)}` : set.rir !== null ? `RIR ${fmt(set.rir)}` : '';
  const showE1rm = exercise.supportsE1rm && exercise.loadModel === 'external_total' && set.setRole !== 'warmup';
  const e1rm =
    showE1rm && set.isCompleted
      ? estimateE1rm(set.loadKg, set.reps, set.rir ?? (set.rpe !== null ? 10 - set.rpe : null))
      : null;
  const loadUnit = exercise.loadModel === 'bodyweight_plus_external' ? '+кг' : exercise.loadModel === 'assisted_bodyweight' ? '−кг' : 'кг';

  const classes = ['lg-set'];
  if (set.isCompleted) classes.push('lg-set--done');
  if (isNext) classes.push('lg-set--next');
  if (set.setRole === 'warmup') classes.push('lg-set--warmup');

  return (
    <li className={classes.join(' ')}>
      <div className="lg-set__main">
        <button type="button" className="lg-set__index" onClick={onMenu} aria-label={`Підхід ${set.setIndex}: меню`}>
          <span>{set.setRole === 'warmup' ? 'Р' : set.setIndex}</span>
          {roleLabel[set.setRole] ? <small>{roleLabel[set.setRole]}</small> : null}
        </button>
        <NumberStepper
          value={set.loadKg}
          step={loadStep}
          decimals
          label="Вага"
          unit={loadUnit}
          onChange={(loadKg) => updateSet(exercise.id, set.id, { loadKg })}
        />
        <NumberStepper
          value={set.reps}
          step={1}
          decimals={false}
          label="Повтори"
          unit="повт"
          onChange={(reps) => updateSet(exercise.id, set.id, { reps })}
        />
        <button
          type="button"
          className={`lg-check${set.isCompleted ? ' lg-check--done' : ''}`}
          onClick={onCheck}
          aria-pressed={set.isCompleted}
          aria-label={set.isCompleted ? 'Змінити оцінку підходу' : 'Підхід виконано'}
        >
          {set.isCompleted ? <span className="lg-check__effort">{effort || '✓'}</span> : '✓'}
        </button>
      </div>
      {(t || e1rm) && (
        <div className="lg-set__meta">
          {t ? (
            <span>
              ціль {t.loadKg !== null ? `${fmt(t.loadKg)} кг × ` : ''}
              {t.repsMin && t.repsMax && t.repsMin !== t.repsMax ? `${t.repsMin}–${t.repsMax}` : (t.repsMax ?? t.repsMin)}
              {t.rpe !== null ? ` @${fmt(t.rpe)}` : ''}
              {t.rir !== null ? ` · RIR ${fmt(t.rir)}` : ''}
            </span>
          ) : (
            <span />
          )}
          {e1rm ? <span className="lg-accent">e1RM ≈ {fmt(Math.round(e1rm * 2) / 2)}</span> : null}
        </div>
      )}
    </li>
  );
}

function ExerciseCard({
  exercise,
  loadStep,
  onCheck,
  onMenu,
}: {
  exercise: LocalExercise;
  loadStep: number;
  onCheck: (set: LocalSet) => void;
  onMenu: (set: LocalSet) => void;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const plan = summarizePlan(exercise);
  const last = summarizeHistory(exercise.lastTime);
  const nextSet = exercise.sets.find((set) => !set.isCompleted);
  const done = exercise.sets.filter((set) => set.isCompleted).length;

  return (
    <section className={`lg-card lg-exercise${nextSet ? '' : ' lg-exercise--done'}`}>
      <header className="lg-exercise__head">
        <div>
          <h2>{exercise.name}</h2>
          {plan ? <p className="lg-small">План: {plan}</p> : null}
          {last ? <p className="lg-small lg-muted">Минулого разу {last}</p> : null}
        </div>
        <span className="lg-pill">
          {done}/{exercise.sets.length}
        </span>
      </header>

      <ol className="lg-sets">
        {exercise.sets.map((set) => (
          <SetRow
            key={set.id}
            exercise={exercise}
            set={set}
            isNext={set.id === nextSet?.id}
            loadStep={loadStep}
            onCheck={() => onCheck(set)}
            onMenu={() => onMenu(set)}
          />
        ))}
      </ol>

      <div className="lg-exercise__foot">
        <button type="button" className="lg-btn lg-btn--ghost" onClick={() => addSet(exercise.id)}>
          + Підхід
        </button>
        {confirmRemove ? (
          <span className="lg-row">
            <button type="button" className="lg-btn lg-btn--danger" onClick={() => removeExercise(exercise.id)}>
              Прибрати
            </button>
            <button type="button" className="lg-btn lg-btn--ghost" onClick={() => setConfirmRemove(false)}>
              Ні
            </button>
          </span>
        ) : (
          <button type="button" className="lg-btn lg-btn--ghost lg-muted" onClick={() => setConfirmRemove(true)}>
            Прибрати вправу
          </button>
        )}
      </div>
    </section>
  );
}

function RestBar() {
  const { rest } = useLogState();
  const now = useNow(250);
  const vibrated = useRef<number | null>(null);

  const remaining = rest ? (rest.endsAt - now) / 1000 : 0;
  const over = rest !== null && remaining <= 0;

  useEffect(() => {
    if (over && rest && vibrated.current !== rest.endsAt) {
      vibrated.current = rest.endsAt;
      if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
    }
  }, [over, rest]);

  if (!rest) return null;
  const progress = rest.totalSec > 0 ? Math.min(1, Math.max(0, 1 - remaining / rest.totalSec)) : 1;

  return (
    <div className={`lg-rest${over ? ' lg-rest--over' : ''}`} role="timer" aria-live="off">
      <div className="lg-rest__bar" style={{ transform: `scaleX(${progress})` }} />
      <div className="lg-rest__row">
        <div>
          <div className="lg-rest__label">{over ? 'Час до наступного підходу' : 'Відпочинок'}</div>
          <div className="lg-rest__time">{over ? `+${fmtDuration(-remaining)}` : fmtDuration(remaining)}</div>
        </div>
        <div className="lg-row">
          <button type="button" className="lg-btn lg-btn--ghost" onClick={() => adjustRest(-15)} aria-label="Мінус 15 секунд">
            −15
          </button>
          <button type="button" className="lg-btn lg-btn--ghost" onClick={() => adjustRest(30)} aria-label="Плюс 30 секунд">
            +30
          </button>
          <button type="button" className="lg-btn lg-btn--primary" onClick={stopRest}>
            {over ? 'Готово' : 'Стоп'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ActiveSession({ bootstrap }: { bootstrap: Bootstrap | undefined }) {
  const { session } = useLogState();
  const now = useNow(1000);
  const [effortFor, setEffortFor] = useState<{ exerciseId: string; setId: string } | null>(null);
  const [menuFor, setMenuFor] = useState<{ exerciseId: string; setId: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);

  useWakeLock(Boolean(session));

  if (!session) return null;

  const loadStep = bootstrap?.settings.loadIncrementKg ?? 2.5;
  const elapsedSec = (now - new Date(session.startedAt).getTime()) / 1000;
  const allSets = session.exercises.flatMap((exercise) => exercise.sets);
  const completed = allSets.filter((set) => set.isCompleted);

  const effortExercise = effortFor ? session.exercises.find((e) => e.id === effortFor.exerciseId) : undefined;
  const effortSet = effortExercise?.sets.find((s) => s.id === effortFor?.setId) ?? null;
  const menuExercise = menuFor ? session.exercises.find((e) => e.id === menuFor.exerciseId) : undefined;
  const menuSet = menuExercise?.sets.find((s) => s.id === menuFor?.setId) ?? null;

  const handlePick = async (option: ExerciseOption) => {
    setPickerOpen(false);
    let lastTime: HistoryEntry | null = null;
    try {
      const history = await apiFetch<{ sessions: HistoryEntry[] }>(
        `/api/log/exercises/${encodeURIComponent(option.key)}/history?limit=1&excludeSessionId=${session.id}`,
      );
      lastTime = history.sessions[0] ?? null;
    } catch {
      // офлайн — додаємо без підказки
    }
    addExercise(option, lastTime);
  };

  return (
    <div className="lg-page lg-page--session">
      <header className="lg-topbar">
        <div className="lg-topbar__title">
          <h1>{session.title}</h1>
          <span className="lg-small lg-muted">
            {fmtDuration(elapsedSec)} · {completed.length}/{allSets.length} підходів
          </span>
        </div>
        <SyncBadge />
      </header>

      <main className="lg-main">
        {session.exercises.length === 0 ? (
          <div className="lg-card lg-empty">
            <p>Додайте першу вправу, щоб почати.</p>
          </div>
        ) : null}

        {session.exercises.map((exercise) => (
          <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            loadStep={loadStep}
            onCheck={(set) => setEffortFor({ exerciseId: exercise.id, setId: set.id })}
            onMenu={(set) => setMenuFor({ exerciseId: exercise.id, setId: set.id })}
          />
        ))}

        <button
          type="button"
          className="lg-btn lg-btn--dashed lg-btn--block"
          onClick={() => setPickerOpen(true)}
          disabled={!bootstrap}
        >
          + Додати вправу
        </button>
      </main>

      <footer className="lg-dock">
        <RestBar />
        <button type="button" className="lg-btn lg-btn--finish lg-btn--block" onClick={() => setFinishOpen(true)}>
          Завершити тренування
        </button>
      </footer>

      <EffortSheet
        open={Boolean(effortSet)}
        mode={effortExercise?.effortMode ?? 'rpe'}
        set={effortSet}
        onClose={() => setEffortFor(null)}
        onPick={(effort) => {
          if (effortFor && effortSet?.isCompleted) {
            // Повторний дотик по виконаному підходу лише змінює оцінку, таймер не чіпаємо
            updateSet(effortFor.exerciseId, effortFor.setId, effort);
          } else if (effortFor) {
            completeSet(effortFor.exerciseId, effortFor.setId, effort);
          }
          setEffortFor(null);
        }}
      />

      <SetMenuSheet
        open={Boolean(menuSet)}
        set={menuSet}
        onClose={() => setMenuFor(null)}
        onRole={(setRole) => {
          if (menuFor) updateSet(menuFor.exerciseId, menuFor.setId, { setRole });
        }}
        onUncomplete={() => {
          if (menuFor) uncompleteSet(menuFor.exerciseId, menuFor.setId);
          setMenuFor(null);
        }}
        onDelete={() => {
          if (menuFor) removeSet(menuFor.exerciseId, menuFor.setId);
          setMenuFor(null);
        }}
      />

      <ExercisePicker
        open={pickerOpen}
        exercises={bootstrap?.exercises ?? []}
        onClose={() => setPickerOpen(false)}
        onPick={(option) => void handlePick(option)}
      />

      <FinishSheet
        open={finishOpen}
        summary={{
          sets: completed.length,
          pending: allSets.length - completed.length,
          minutes: Math.max(1, Math.round(elapsedSec / 60)),
        }}
        onClose={() => setFinishOpen(false)}
        onFinish={(rpe, notes) => {
          setFinishOpen(false);
          finishSession(rpe, notes);
        }}
        onAbandon={() => {
          setFinishOpen(false);
          abandonSession();
        }}
      />
    </div>
  );
}
