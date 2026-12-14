export type FormulaId =
  | 'epley'
  | 'brzycki'
  | 'lombardi'
  | 'mayhew'
  | 'oconner'
  | 'wathan';

export interface WorkoutSet {
  reps: number;
  weightKg: number;
  rpe?: number;
  rir?: number;
  note?: string;
}

export interface ExerciseLog {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  sets: WorkoutSet[];
}

export interface WorkoutLog {
  id: string;
  date: string;
  title: string;
  focus: string;
  durationMin: number;
  sessionRpe?: number;
  readiness: number;
  notes: string;
  exercises: ExerciseLog[];
}

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'horizontal_push'
  | 'horizontal_pull'
  | 'vertical_push'
  | 'vertical_pull'
  | 'single_leg'
  | 'curl'
  | 'other';

export interface ExerciseDefinition {
  name: string;
  movementPattern: MovementPattern;
  region: 'upper' | 'lower' | 'full';
  pushPull: 'push' | 'pull' | 'neutral';
  liftClass: 'competition' | 'primary' | 'secondary' | 'accessory';
  primaryMuscles: string[];
}

export interface WorkoutReadinessSignals {
  sleepQuality: number;
  soreness: number;
  stress: number;
  motivation: number;
  recovery: number;
  bodyweightKg?: number;
}

export interface WeekTargetPlan {
  label: string;
  focus: string;
  plannedTonnage: number;
  plannedAvgIntensityPct: number;
  plannedHardSets: number;
  plannedDensityKgPerMin: number;
  targetMovementBias: Partial<Record<MovementPattern, number>>;
  deload?: boolean;
}

export interface BlockBlueprint {
  id: string;
  name: string;
  goal: string;
  strategy: string;
  primaryLifts: string[];
  weekPlans: WeekTargetPlan[];
}

export interface ThemePreset {
  id: string;
  name: string;
  style: string;
  description: string;
  accent: string;
  accentSoft: string;
  chartColors: string[];
}
