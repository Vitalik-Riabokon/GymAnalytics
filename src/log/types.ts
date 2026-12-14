export type SetRole = 'warmup' | 'top' | 'backoff' | 'working' | 'amrap' | 'drop' | 'cluster';
export type EffortMode = 'rpe' | 'rir';

export interface ExerciseOption {
  key: string;
  name: string;
  equipmentType: string;
  laterality: string;
  loadModel: string;
  supportsE1rm: boolean;
  familyKey: string;
}

export interface PlannedSessionOption {
  id: string;
  label: string;
  weekIndex: number;
  weekLabel: string;
  blockName: string;
  scheduledDate: string;
  stressLevel: string | null;
  isDeload: boolean;
  done: boolean;
}

export interface RecentSession {
  id: string;
  localDate: string;
  title: string | null;
  sessionRpe: number | null;
  durationMin: number | null;
  workingSets: number;
  volumeKg: number;
}

export interface Bootstrap {
  athlete: { name: string; bodyweightKg: number };
  settings: { loadIncrementKg: number; hardSetMaxRir: number; e1rmMaxReps: number; unitSystem: string };
  exercises: ExerciseOption[];
  planned: PlannedSessionOption[];
  recent: RecentSession[];
  activeSessionId: string | null;
  readinessDoneToday: boolean;
}

export interface HistorySet {
  load: number;
  reps: number;
  rpe: number | null;
  rir: number | null;
  role: string;
}

export interface HistoryEntry {
  date: string;
  sets: HistorySet[];
}

export interface PlannedSetTarget {
  plannedSetId: string;
  setIndex: number;
  setRole: SetRole;
  repsMin: number | null;
  repsMax: number | null;
  percent1rm: number | null;
  rpe: number | null;
  rir: number | null;
  loadKg: number | null;
  restSec: number | null;
}

export interface PrefillExercise {
  plannedExerciseId: string;
  exerciseKey: string;
  name: string;
  loadModel: string;
  supportsE1rm: boolean;
  sequence: number;
  prescriptionMode: string;
  sets: PlannedSetTarget[];
  lastTime: HistoryEntry | null;
}

export interface Prefill {
  plannedSessionId: string;
  title: string;
  isDeload: boolean;
  exercises: PrefillExercise[];
}

/** Підхід у локальному стані телефона. */
export interface LocalSet {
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
  restBeforeSec: number | null;
  target: Omit<PlannedSetTarget, 'plannedSetId' | 'setIndex' | 'setRole'> | null;
  /** Чи вже ставили цей підхід у чергу на сервер (щоб знати, чи треба відправляти зміни). */
  sent: boolean;
}

export interface LocalExercise {
  id: string;
  exerciseKey: string;
  name: string;
  loadModel: string;
  supportsE1rm: boolean;
  plannedExerciseId: string | null;
  sequence: number;
  effortMode: EffortMode;
  lastTime: HistoryEntry | null;
  sets: LocalSet[];
  sent: boolean;
}

export interface LocalSession {
  id: string;
  plannedSessionId: string | null;
  title: string;
  localDate: string;
  startedAt: string;
  endedAt: string | null;
  durationMin: number | null;
  sessionRpe: number | null;
  status: 'in_progress' | 'completed' | 'abandoned';
  notes: string;
  exercises: LocalExercise[];
}

export type OutboxEntity = 'sessions' | 'session-exercises' | 'sets' | 'readiness';

export interface OutboxItem {
  key: string; // entity:id — для злиття повторних змін одного запису
  entity: OutboxEntity;
  id: string;
  method: 'PUT' | 'DELETE';
  body?: unknown;
  attempts: number;
}
