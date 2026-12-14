import { useSyncExternalStore } from 'react';
import { localIsoDate, localIsoTimestamp, newId } from './ids';
import type {
  EffortMode,
  ExerciseOption,
  HistoryEntry,
  LocalExercise,
  LocalSession,
  LocalSet,
  OutboxEntity,
  OutboxItem,
  Prefill,
  SetRole,
} from './types';

/**
 * Локальний стан тренування + офлайн-черга змін.
 *
 * Усе, що робить користувач, спершу змінює стан на телефоні (миттєво, без мережі) і
 * зберігається в localStorage. Зміни для сервера стають у чергу (outbox) і
 * відправляються по порядку: батьківський запис завжди раніше за дочірній.
 * Повторна відправка безпечна, бо сервер робить upsert за id.
 */

const STORAGE_KEY = 'pa.log.v1';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

export interface RestTimer {
  endsAt: number;
  totalSec: number;
}

export interface LogState {
  session: LocalSession | null;
  outbox: OutboxItem[];
  sync: { status: SyncStatus; lastError: string | null; lastSyncedAt: string | null };
  rest: RestTimer | null;
  lastFinished: { title: string; sets: number; volumeKg: number; durationMin: number | null } | null;
}

const initialState: LogState = {
  session: null,
  outbox: [],
  sync: { status: 'idle', lastError: null, lastSyncedAt: null },
  rest: null,
  lastFinished: null,
};

function load(): LogState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialState;
    const parsed = JSON.parse(raw) as Partial<LogState>;
    return {
      ...initialState,
      ...parsed,
      sync: { ...initialState.sync, ...parsed.sync, status: 'idle' },
    };
  } catch {
    return initialState;
  }
}

let state: LogState = typeof localStorage === 'undefined' ? initialState : load();
const listeners = new Set<() => void>();

function setState(updater: (prev: LogState) => LogState) {
  state = updater(state);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // переповнене сховище не повинно ламати запис тренування
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLogState() {
  return useSyncExternalStore(subscribe, () => state);
}

export function getLogState() {
  return state;
}

// ---------------------------------------------------------------------------
// Черга
// ---------------------------------------------------------------------------

let inFlightKey: string | null = null;

function enqueue(entity: OutboxEntity, id: string, method: 'PUT' | 'DELETE', body?: unknown) {
  const key = `${entity}:${id}`;
  setState((prev) => {
    let outbox = prev.outbox;
    if (method === 'DELETE') {
      // Неспрямовані ще PUT цього запису більше не потрібні
      outbox = outbox.filter((item) => item.key !== key || item.key === inFlightKey);
    } else {
      const index = outbox.findIndex((item) => item.key === key && item.method === 'PUT');
      // Якщо такий PUT уже в черзі й не летить зараз — просто оновлюємо тіло на місці
      if (index >= 0 && !(index === 0 && inFlightKey === key)) {
        outbox = outbox.map((item, i) => (i === index ? { ...item, body, attempts: 0 } : item));
        return { ...prev, outbox };
      }
    }
    return { ...prev, outbox: [...outbox, { key, entity, id, method, body, attempts: 0 }] };
  });
  scheduleFlush();
}

/** Прибрати з черги ще не відправлені записи, які посилаються на вказаного батька. */
function dropPendingChildren(field: 'sessionExerciseId', parentId: string) {
  setState((prev) => ({
    ...prev,
    outbox: prev.outbox.filter((item) => {
      if (item.key === inFlightKey || item.method !== 'PUT') return true;
      const body = item.body as Record<string, unknown> | undefined;
      return body?.[field] !== parentId;
    }),
  }));
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;

function scheduleFlush(delay = 250) {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, delay);
}

function urlFor(item: OutboxItem) {
  if (item.entity === 'readiness') return `/api/log/readiness/${item.id}`;
  return `/api/log/${item.entity}/${item.id}`;
}

export async function flush() {
  if (flushing) return;
  flushing = true;

  try {
    while (state.outbox.length > 0) {
      const item = state.outbox[0];
      inFlightKey = item.key;
      setState((prev) => ({ ...prev, sync: { ...prev.sync, status: 'syncing' } }));

      let response: Response;
      try {
        response = await fetch(urlFor(item), {
          method: item.method,
          headers: item.body ? { 'Content-Type': 'application/json' } : undefined,
          body: item.body ? JSON.stringify(item.body) : undefined,
        });
      } catch {
        // Немає мережі: чекаємо, черга лишається
        setState((prev) => ({ ...prev, sync: { ...prev.sync, status: 'offline' } }));
        return;
      }

      const removeHead = (error: string | null) =>
        setState((prev) => ({
          ...prev,
          outbox: prev.outbox[0] === item ? prev.outbox.slice(1) : prev.outbox.filter((x) => x !== item),
          sync: {
            status: prev.outbox.length > 1 ? 'syncing' : error ? 'error' : 'idle',
            lastError: error ?? prev.sync.lastError,
            lastSyncedAt: new Date().toISOString(),
          },
        }));

      if (response.ok) {
        removeHead(null);
        continue;
      }

      if (response.status === 400 || response.status === 422) {
        // Дані некоректні — повтор не допоможе. Не блокуємо решту черги.
        const text = await response.text().catch(() => '');
        removeHead(`Сервер відхилив запис (${response.status}). ${text.slice(0, 160)}`);
        continue;
      }

      if (response.status === 409 && item.attempts >= 20) {
        removeHead('Запис без батьківського елемента пропущено після 20 спроб.');
        continue;
      }

      // 409 (батько ще не дійшов) або 5xx — спробуємо пізніше
      setState((prev) => ({
        ...prev,
        outbox: prev.outbox.map((x) => (x === item ? { ...x, attempts: x.attempts + 1 } : x)),
        sync: { ...prev.sync, status: 'error', lastError: `Помилка сервера ${response.status}, повторимо.` },
      }));
      return;
    }
  } finally {
    inFlightKey = null;
    flushing = false;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => scheduleFlush(0));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') scheduleFlush(0);
  });
  setInterval(() => {
    if (state.outbox.length > 0 && !flushing) void flush();
  }, 15000);
  if (state.outbox.length > 0) scheduleFlush(500);
}

// ---------------------------------------------------------------------------
// Перетворення локального стану в тіла запитів
// ---------------------------------------------------------------------------

function sessionBody(session: LocalSession) {
  return {
    plannedSessionId: session.plannedSessionId,
    localDate: session.localDate,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    durationMin: session.durationMin,
    sessionRpe: session.sessionRpe,
    title: session.title,
    status: session.status,
    notes: session.notes || null,
  };
}

function exerciseBody(sessionId: string, exercise: LocalExercise) {
  return {
    sessionId,
    exerciseKey: exercise.exerciseKey,
    plannedExerciseId: exercise.plannedExerciseId,
    sequence: exercise.sequence,
  };
}

function setBody(exerciseId: string, set: LocalSet) {
  return {
    sessionExerciseId: exerciseId,
    plannedSetId: set.plannedSetId,
    setIndex: set.setIndex,
    setRole: set.setRole,
    loadKg: set.loadKg,
    reps: set.reps,
    rpe: set.rpe,
    rir: set.rir,
    reachedFailure: set.reachedFailure,
    restBeforeSec: set.restBeforeSec,
    isCompleted: set.isCompleted,
    completedAt: set.completedAt,
  };
}

// ---------------------------------------------------------------------------
// Дії
// ---------------------------------------------------------------------------

function updateSession(mutator: (session: LocalSession) => LocalSession) {
  setState((prev) => (prev.session ? { ...prev, session: mutator(prev.session) } : prev));
}

function findExercise(exerciseId: string) {
  return state.session?.exercises.find((exercise) => exercise.id === exerciseId) ?? null;
}

function effortModeFor(prescriptionMode: string | null, supportsE1rm: boolean): EffortMode {
  if (prescriptionMode === 'rir') return 'rir';
  if (prescriptionMode) return 'rpe';
  return supportsE1rm ? 'rpe' : 'rir';
}

export function startFromPrefill(prefill: Prefill) {
  const session: LocalSession = {
    id: newId(),
    plannedSessionId: prefill.plannedSessionId,
    title: prefill.title,
    localDate: localIsoDate(),
    startedAt: localIsoTimestamp(),
    endedAt: null,
    durationMin: null,
    sessionRpe: null,
    status: 'in_progress',
    notes: '',
    exercises: prefill.exercises.map((exercise, index) => ({
      id: newId(),
      exerciseKey: exercise.exerciseKey,
      name: exercise.name,
      loadModel: exercise.loadModel,
      supportsE1rm: exercise.supportsE1rm,
      plannedExerciseId: exercise.plannedExerciseId,
      sequence: index + 1,
      effortMode: effortModeFor(exercise.prescriptionMode, exercise.supportsE1rm),
      lastTime: exercise.lastTime,
      sent: false,
      sets: exercise.sets.map((target) => ({
        id: newId(),
        plannedSetId: target.plannedSetId,
        setIndex: target.setIndex,
        setRole: target.setRole,
        loadKg: target.loadKg ?? exercise.lastTime?.sets[target.setIndex - 1]?.load ?? 0,
        reps: target.repsMax ?? target.repsMin ?? 5,
        rpe: null,
        rir: null,
        reachedFailure: false,
        isCompleted: false,
        completedAt: null,
        restBeforeSec: null,
        sent: false,
        target: {
          repsMin: target.repsMin,
          repsMax: target.repsMax,
          percent1rm: target.percent1rm,
          rpe: target.rpe,
          rir: target.rir,
          loadKg: target.loadKg,
          restSec: target.restSec,
        },
      })),
    })),
  };

  setState((prev) => ({ ...prev, session, rest: null, lastFinished: null }));
  enqueue('sessions', session.id, 'PUT', sessionBody(session));
}

export function startEmpty(title = 'Вільне тренування') {
  const session: LocalSession = {
    id: newId(),
    plannedSessionId: null,
    title,
    localDate: localIsoDate(),
    startedAt: localIsoTimestamp(),
    endedAt: null,
    durationMin: null,
    sessionRpe: null,
    status: 'in_progress',
    notes: '',
    exercises: [],
  };
  setState((prev) => ({ ...prev, session, rest: null, lastFinished: null }));
  enqueue('sessions', session.id, 'PUT', sessionBody(session));
}

interface ServerSession {
  id: string;
  planned_session_id: string | null;
  local_date: string;
  started_at: string | null;
  title: string | null;
  notes: string | null;
  exercises: Array<{
    id: string;
    exerciseKey: string;
    name: string;
    plannedExerciseId: string | null;
    sequence: number;
    sets: Array<{
      id: string;
      plannedSetId: string | null;
      setIndex: number;
      setRole: SetRole;
      loadKg: number;
      reps: number;
      rpe: number | null;
      rir: number | null;
      reachedFailure: boolean;
      isCompleted: boolean;
      completedAt: string | null;
    }>;
  }>;
}

/** Продовжити сесію, розпочату на іншому пристрої. */
export function resumeFromServer(server: ServerSession, exercises: ExerciseOption[]) {
  const session: LocalSession = {
    id: server.id,
    plannedSessionId: server.planned_session_id,
    title: server.title ?? 'Тренування',
    localDate: server.local_date,
    startedAt: server.started_at ?? localIsoTimestamp(),
    endedAt: null,
    durationMin: null,
    sessionRpe: null,
    status: 'in_progress',
    notes: server.notes ?? '',
    exercises: server.exercises.map((exercise) => {
      const option = exercises.find((item) => item.key === exercise.exerciseKey);
      return {
        id: exercise.id,
        exerciseKey: exercise.exerciseKey,
        name: exercise.name,
        loadModel: option?.loadModel ?? 'external_total',
        supportsE1rm: option?.supportsE1rm ?? false,
        plannedExerciseId: exercise.plannedExerciseId,
        sequence: exercise.sequence,
        effortMode: effortModeFor(null, option?.supportsE1rm ?? false),
        lastTime: null,
        sent: true,
        sets: exercise.sets.map((set) => ({ ...set, restBeforeSec: null, target: null, sent: true })),
      };
    }),
  };
  setState((prev) => ({ ...prev, session, rest: null }));
}

export function addExercise(option: ExerciseOption, lastTime: HistoryEntry | null) {
  const session = state.session;
  if (!session) return;
  const lastSets = lastTime?.sets.filter((set) => set.role !== 'warmup') ?? [];
  const template = lastSets.length > 0 ? lastSets : [{ load: 0, reps: 8 }, { load: 0, reps: 8 }, { load: 0, reps: 8 }];

  const exercise: LocalExercise = {
    id: newId(),
    exerciseKey: option.key,
    name: option.name,
    loadModel: option.loadModel,
    supportsE1rm: option.supportsE1rm,
    plannedExerciseId: null,
    sequence: session.exercises.length + 1,
    effortMode: effortModeFor(null, option.supportsE1rm),
    lastTime,
    sent: false,
    sets: template.map((set, index) => ({
      id: newId(),
      plannedSetId: null,
      setIndex: index + 1,
      setRole: 'working',
      loadKg: set.load,
      reps: set.reps,
      rpe: null,
      rir: null,
      reachedFailure: false,
      isCompleted: false,
      completedAt: null,
      restBeforeSec: null,
      target: null,
      sent: false,
    })),
  };

  updateSession((s) => ({ ...s, exercises: [...s.exercises, exercise] }));
}

export function removeExercise(exerciseId: string) {
  const exercise = findExercise(exerciseId);
  if (!exercise) return;
  updateSession((s) => ({
    ...s,
    exercises: s.exercises
      .filter((item) => item.id !== exerciseId)
      .map((item, index) => ({ ...item, sequence: index + 1 })),
  }));
  if (exercise.sent) {
    dropPendingChildren('sessionExerciseId', exerciseId);
    enqueue('session-exercises', exerciseId, 'DELETE');
  }
}

export function addSet(exerciseId: string) {
  const exercise = findExercise(exerciseId);
  if (!exercise) return;
  const last = exercise.sets.at(-1);
  const set: LocalSet = {
    id: newId(),
    plannedSetId: null,
    setIndex: (last?.setIndex ?? 0) + 1,
    setRole: last?.setRole === 'top' ? 'backoff' : (last?.setRole ?? 'working'),
    loadKg: last?.loadKg ?? 0,
    reps: last?.reps ?? 8,
    rpe: null,
    rir: null,
    reachedFailure: false,
    isCompleted: false,
    completedAt: null,
    restBeforeSec: null,
    target: null,
    sent: false,
  };
  updateSession((s) => ({
    ...s,
    exercises: s.exercises.map((item) => (item.id === exerciseId ? { ...item, sets: [...item.sets, set] } : item)),
  }));
}

export function removeSet(exerciseId: string, setId: string) {
  const set = findExercise(exerciseId)?.sets.find((item) => item.id === setId);
  if (!set) return;
  updateSession((s) => ({
    ...s,
    exercises: s.exercises.map((item) =>
      item.id === exerciseId
        ? {
            ...item,
            sets: item.sets
              .filter((x) => x.id !== setId)
              .map((x, index) => ({ ...x, setIndex: index + 1 })),
          }
        : item,
    ),
  }));
  if (set.sent) {
    enqueue('sets', setId, 'DELETE');
  }
  // Номери інших відправлених підходів змістились — оновимо їх на сервері
  findExercise(exerciseId)?.sets.forEach((x) => {
    if (x.sent) enqueue('sets', x.id, 'PUT', setBody(exerciseId, x));
  });
}

/** Переконатися, що вправа вже стоїть у черзі раніше за свої підходи. */
function ensureExerciseQueued(exerciseId: string) {
  const session = state.session;
  const exercise = findExercise(exerciseId);
  if (!session || !exercise || exercise.sent) return;
  enqueue('session-exercises', exercise.id, 'PUT', exerciseBody(session.id, exercise));
  updateSession((s) => ({
    ...s,
    exercises: s.exercises.map((item) => (item.id === exerciseId ? { ...item, sent: true } : item)),
  }));
}

export function updateSet(exerciseId: string, setId: string, patch: Partial<Pick<LocalSet, 'loadKg' | 'reps' | 'rpe' | 'rir' | 'reachedFailure' | 'setRole'>>) {
  updateSession((s) => ({
    ...s,
    exercises: s.exercises.map((item) =>
      item.id === exerciseId
        ? { ...item, sets: item.sets.map((x) => (x.id === setId ? { ...x, ...patch } : x)) }
        : item,
    ),
  }));
  const set = findExercise(exerciseId)?.sets.find((item) => item.id === setId);
  if (set?.sent) {
    enqueue('sets', set.id, 'PUT', setBody(exerciseId, set));
  }
}

function lastCompletionTime() {
  let latest = 0;
  state.session?.exercises.forEach((exercise) =>
    exercise.sets.forEach((set) => {
      if (set.isCompleted && set.completedAt) {
        latest = Math.max(latest, new Date(set.completedAt).getTime());
      }
    }),
  );
  return latest;
}

export function completeSet(exerciseId: string, setId: string, effort: { rpe: number | null; rir: number | null; reachedFailure: boolean }) {
  const now = new Date();
  const previous = lastCompletionTime();
  const restBeforeSec = previous > 0 ? Math.min(3600, Math.round((now.getTime() - previous) / 1000)) : null;

  ensureExerciseQueued(exerciseId);
  updateSession((s) => ({
    ...s,
    exercises: s.exercises.map((item) =>
      item.id === exerciseId
        ? {
            ...item,
            sets: item.sets.map((x) =>
              x.id === setId
                ? {
                    ...x,
                    ...effort,
                    isCompleted: true,
                    completedAt: localIsoTimestamp(now),
                    restBeforeSec: x.restBeforeSec ?? restBeforeSec,
                    sent: true,
                  }
                : x,
            ),
          }
        : item,
    ),
  }));

  const exercise = findExercise(exerciseId);
  const set = exercise?.sets.find((item) => item.id === setId);
  if (!exercise || !set) return;
  enqueue('sets', set.id, 'PUT', setBody(exerciseId, set));

  // Таймер відпочинку: з плану, інакше 3 хв для основних, 90 с для допоміжних
  const next = exercise.sets.find((item) => !item.isCompleted);
  const restSec = next?.target?.restSec ?? set.target?.restSec ?? (exercise.effortMode === 'rpe' ? 180 : 90);
  startRest(restSec);
}

export function uncompleteSet(exerciseId: string, setId: string) {
  updateSession((s) => ({
    ...s,
    exercises: s.exercises.map((item) =>
      item.id === exerciseId
        ? {
            ...item,
            sets: item.sets.map((x) =>
              x.id === setId ? { ...x, isCompleted: false, completedAt: null } : x,
            ),
          }
        : item,
    ),
  }));
  const set = findExercise(exerciseId)?.sets.find((item) => item.id === setId);
  if (set?.sent) enqueue('sets', set.id, 'PUT', setBody(exerciseId, set));
}

export function startRest(totalSec: number) {
  setState((prev) => ({ ...prev, rest: { endsAt: Date.now() + totalSec * 1000, totalSec } }));
}

export function adjustRest(deltaSec: number) {
  setState((prev) =>
    prev.rest
      ? { ...prev, rest: { endsAt: prev.rest.endsAt + deltaSec * 1000, totalSec: Math.max(0, prev.rest.totalSec + deltaSec) } }
      : prev,
  );
}

export function stopRest() {
  setState((prev) => ({ ...prev, rest: null }));
}

export function finishSession(sessionRpe: number | null, notes: string) {
  const session = state.session;
  if (!session) return;
  const ended = new Date();
  const durationMin = Math.max(1, Math.round((ended.getTime() - new Date(session.startedAt).getTime()) / 60000));
  const finished: LocalSession = {
    ...session,
    endedAt: localIsoTimestamp(ended),
    durationMin: Math.min(600, durationMin),
    sessionRpe,
    notes,
    status: 'completed',
  };

  const completed = finished.exercises.flatMap((exercise) => exercise.sets.filter((set) => set.isCompleted));
  enqueue('sessions', finished.id, 'PUT', sessionBody(finished));
  setState((prev) => ({
    ...prev,
    session: null,
    rest: null,
    lastFinished: {
      title: finished.title,
      sets: completed.filter((set) => set.setRole !== 'warmup').length,
      volumeKg: Math.round(completed.reduce((sum, set) => sum + set.loadKg * set.reps, 0)),
      durationMin: finished.durationMin,
    },
  }));
}

export function abandonSession() {
  const session = state.session;
  if (!session) return;
  // Дочірні записи не викидаємо з черги: аналітика й так ігнорує скасовані сесії,
  // а "осиротілі" підходи блокували б чергу помилкою 409.
  enqueue('sessions', session.id, 'PUT', sessionBody({ ...session, status: 'abandoned' }));
  setState((prev) => ({ ...prev, session: null, rest: null }));
}

export function saveReadiness(date: string, values: Record<string, number | null>) {
  enqueue('readiness', date, 'PUT', values);
}

export function dismissLastFinished() {
  setState((prev) => ({ ...prev, lastFinished: null }));
}

/** e1RM для підказки на екрані (Epley з урахуванням запасу повторів). */
export function estimateE1rm(loadKg: number, reps: number, rir: number | null, maxReps = 12) {
  const toFailure = reps + (rir ?? 0);
  if (loadKg <= 0 || reps < 1 || toFailure > maxReps || (rir ?? 0) > 3) return null;
  return toFailure === 1 ? loadKg : loadKg * (1 + toFailure / 30);
}
