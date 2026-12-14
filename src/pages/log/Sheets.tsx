import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { EffortMode, ExerciseOption, LocalSet } from '../../log/types';
import { fmt } from './format';

export function BottomSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="lg-sheet-backdrop" onClick={onClose}>
      <div
        className="lg-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="lg-sheet__handle" aria-hidden="true" />
        <div className="lg-sheet__head">
          <h2>{title}</h2>
          <button type="button" className="lg-icon-btn" onClick={onClose} aria-label="Закрити">
            ✕
          </button>
        </div>
        <div className="lg-sheet__body">{children}</div>
      </div>
    </div>
  );
}

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const RIR_OPTIONS = [0, 1, 2, 3, 4];

const rpeHint: Record<string, string> = {
  '6': '4+ повтори в запасі',
  '6.5': '3–4 в запасі',
  '7': '3 в запасі',
  '7.5': '2–3 в запасі',
  '8': '2 в запасі',
  '8.5': '1–2 в запасі',
  '9': '1 в запасі',
  '9.5': 'можливо ще 1',
  '10': 'відмова / максимум',
};

/** Після ✓: одним дотиком зафіксувати, наскільки важко було. */
export function EffortSheet({
  open,
  mode,
  set,
  onPick,
  onClose,
}: {
  open: boolean;
  mode: EffortMode;
  set: LocalSet | null;
  onPick: (effort: { rpe: number | null; rir: number | null; reachedFailure: boolean }) => void;
  onClose: () => void;
}) {
  const target = mode === 'rpe' ? set?.target?.rpe : set?.target?.rir;
  const options = mode === 'rpe' ? RPE_OPTIONS : RIR_OPTIONS;

  return (
    <BottomSheet open={open} title={mode === 'rpe' ? 'Наскільки важко? (RPE)' : 'Скільки ще могли б? (RIR)'} onClose={onClose}>
      {set ? (
        <p className="lg-muted lg-sheet__lead">
          {fmt(set.loadKg)} кг × {set.reps}
          {target !== null && target !== undefined ? ` · ціль ${mode.toUpperCase()} ${fmt(target)}` : ''}
        </p>
      ) : null}
      <div className={`lg-effort-grid lg-effort-grid--${mode}`}>
        {options.map((value) => (
          <button
            key={value}
            type="button"
            className={`lg-effort${value === target ? ' lg-effort--target' : ''}`}
            onClick={() =>
              onPick(
                mode === 'rpe'
                  ? { rpe: value, rir: null, reachedFailure: value === 10 }
                  : { rpe: null, rir: value, reachedFailure: value === 0 },
              )
            }
          >
            <span className="lg-effort__value">{mode === 'rir' && value === 4 ? '4+' : fmt(value)}</span>
            <span className="lg-effort__hint">
              {mode === 'rpe' ? rpeHint[String(value)] : value === 0 ? 'відмова' : value === 4 ? 'легко' : 'в запасі'}
            </span>
          </button>
        ))}
      </div>
      <button
        type="button"
        className="lg-btn lg-btn--ghost lg-btn--block"
        onClick={() => onPick({ rpe: null, rir: null, reachedFailure: false })}
      >
        Без оцінки
      </button>
    </BottomSheet>
  );
}

export function ExercisePicker({
  open,
  exercises,
  onPick,
  onClose,
}: {
  open: boolean;
  exercises: ExerciseOption[];
  onPick: (exercise: ExerciseOption) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? exercises.filter((exercise) => exercise.name.toLowerCase().includes(q)) : exercises;
  }, [exercises, query]);

  return (
    <BottomSheet open={open} title="Додати вправу" onClose={onClose}>
      <input
        className="lg-search"
        type="search"
        placeholder="Пошук вправи"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
      />
      <ul className="lg-pick-list">
        {filtered.map((exercise) => (
          <li key={exercise.key}>
            <button
              type="button"
              className="lg-pick"
              onClick={() => {
                setQuery('');
                onPick(exercise);
              }}
            >
              <span>{exercise.name}</span>
              <span className="lg-muted">{equipmentLabel[exercise.equipmentType] ?? exercise.equipmentType}</span>
            </button>
          </li>
        ))}
        {filtered.length === 0 ? <li className="lg-muted lg-pad">Нічого не знайдено</li> : null}
      </ul>
    </BottomSheet>
  );
}

const equipmentLabel: Record<string, string> = {
  barbell: 'штанга',
  dumbbell: 'гантелі',
  machine: 'тренажер',
  cable: 'блок',
  bodyweight: 'власна вага',
  smith: 'Сміт',
  band: 'резина',
  other: 'інше',
};

const SESSION_RPE = [
  { value: 1, label: 'дуже легко' },
  { value: 2, label: 'легко' },
  { value: 3, label: 'помірно' },
  { value: 4, label: 'трохи важко' },
  { value: 5, label: 'важко' },
  { value: 6, label: '' },
  { value: 7, label: 'дуже важко' },
  { value: 8, label: '' },
  { value: 9, label: '' },
  { value: 10, label: 'максимум' },
];

export function FinishSheet({
  open,
  summary,
  onFinish,
  onAbandon,
  onClose,
}: {
  open: boolean;
  summary: { sets: number; pending: number; minutes: number };
  onFinish: (sessionRpe: number | null, notes: string) => void;
  onAbandon: () => void;
  onClose: () => void;
}) {
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  return (
    <BottomSheet open={open} title="Завершити тренування" onClose={onClose}>
      <p className="lg-muted lg-sheet__lead">
        {summary.sets} підходів · {summary.minutes} хв
        {summary.pending > 0 ? ` · ${summary.pending} не виконано (не збережуться)` : ''}
      </p>
      <h3 className="lg-label">Наскільки важким було тренування загалом?</h3>
      <p className="lg-muted lg-small">
        Шкала CR-10 (sRPE). Найточніше — оцінити через ~30 хв після тренування, але можна й зараз.
      </p>
      <div className="lg-srpe-grid">
        {SESSION_RPE.map((item) => (
          <button
            key={item.value}
            type="button"
            className={`lg-srpe${rpe === item.value ? ' lg-srpe--active' : ''}`}
            onClick={() => setRpe(item.value)}
            aria-pressed={rpe === item.value}
          >
            <span className="lg-srpe__value">{item.value}</span>
            {item.label ? <span className="lg-srpe__label">{item.label}</span> : null}
          </button>
        ))}
      </div>
      <textarea
        className="lg-notes"
        placeholder="Нотатка (самопочуття, біль, техніка)…"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        rows={2}
      />
      <button type="button" className="lg-btn lg-btn--primary lg-btn--block" onClick={() => onFinish(rpe, notes)}>
        Зберегти тренування
      </button>
      {confirmAbandon ? (
        <div className="lg-confirm">
          <span>Скасувати це тренування? Воно не потрапить в аналітику.</span>
          <div className="lg-row">
            <button type="button" className="lg-btn lg-btn--danger" onClick={onAbandon}>
              Так, скасувати
            </button>
            <button type="button" className="lg-btn lg-btn--ghost" onClick={() => setConfirmAbandon(false)}>
              Ні
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="lg-btn lg-btn--ghost lg-btn--block" onClick={() => setConfirmAbandon(true)}>
          Скасувати тренування
        </button>
      )}
    </BottomSheet>
  );
}

export function SetMenuSheet({
  open,
  set,
  onRole,
  onDelete,
  onUncomplete,
  onClose,
}: {
  open: boolean;
  set: LocalSet | null;
  onRole: (role: 'warmup' | 'working' | 'top' | 'backoff') => void;
  onDelete: () => void;
  onUncomplete: () => void;
  onClose: () => void;
}) {
  if (!set) return null;
  const roles: { value: 'warmup' | 'working' | 'top' | 'backoff'; label: string }[] = [
    { value: 'warmup', label: 'Розминка' },
    { value: 'working', label: 'Робочий' },
    { value: 'top', label: 'Топ' },
    { value: 'backoff', label: 'Бекоф' },
  ];

  return (
    <BottomSheet open={open} title={`Підхід ${set.setIndex}`} onClose={onClose}>
      <h3 className="lg-label">Тип підходу</h3>
      <div className="lg-chip-row">
        {roles.map((role) => (
          <button
            key={role.value}
            type="button"
            className={`lg-chip${set.setRole === role.value ? ' lg-chip--active' : ''}`}
            onClick={() => onRole(role.value)}
            aria-pressed={set.setRole === role.value}
          >
            {role.label}
          </button>
        ))}
      </div>
      <p className="lg-muted lg-small">Розминка не враховується в обсязі, важких підходах і e1RM.</p>
      {set.isCompleted ? (
        <button type="button" className="lg-btn lg-btn--ghost lg-btn--block" onClick={onUncomplete}>
          Позначити як не виконаний
        </button>
      ) : null}
      <button type="button" className="lg-btn lg-btn--danger lg-btn--block" onClick={onDelete}>
        Видалити підхід
      </button>
    </BottomSheet>
  );
}
