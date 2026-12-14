create table if not exists athletes (
  id text primary key,
  display_name text not null,
  primary_goal text not null,
  training_age_months int not null,
  bodyweight_kg numeric(6,2) not null,
  created_at timestamptz not null default now()
);

create table if not exists muscles (
  key text primary key,
  name_uk text not null,
  sort_order int not null
);

create table if not exists movement_patterns (
  key text primary key,
  name_uk text not null,
  parent_key text null references movement_patterns(key)
);

create table if not exists exercise_families (
  key text primary key,
  name_uk text not null
);

create table if not exists exercises (
  key text primary key,
  family_key text not null references exercise_families(key),
  canonical_exercise_key text not null,
  parent_exercise_key text null references exercises(key),
  name_uk text not null,
  equipment_type text not null,
  laterality text not null,
  load_model text not null,
  compare_scope text not null,
  supports_e1rm boolean not null default true,
  supports_percent_e1rm boolean not null default true,
  bodyweight_coeff numeric(4,2),
  inheritance_mode text not null,
  basis text not null,
  created_at timestamptz not null default now()
);

create table if not exists exercise_muscle_map (
  exercise_key text not null references exercises(key) on delete cascade,
  muscle_key text not null references muscles(key),
  coeff numeric(4,2) not null,
  role text not null,
  basis text not null,
  primary key (exercise_key, muscle_key)
);

create table if not exists exercise_pattern_map (
  exercise_key text not null references exercises(key) on delete cascade,
  pattern_key text not null references movement_patterns(key),
  coeff numeric(4,2) not null,
  role text not null,
  basis text not null,
  primary key (exercise_key, pattern_key)
);

create table if not exists rules (
  id text primary key,
  category text not null,
  title_uk text not null,
  basis text not null,
  severity text not null,
  base_confidence text not null,
  required_inputs text[] not null,
  condition_json jsonb not null,
  action_json jsonb not null,
  priority int not null,
  conflict_resolution text not null,
  cooldown_hours int not null,
  repeat_policy text not null,
  enabled boolean not null default true
);

create table if not exists weekly_metrics (
  athlete_id text not null references athletes(id) on delete cascade,
  week_start date not null,
  week_label text not null,
  volume_load int not null,
  srpe_load int not null,
  monotony numeric(5,2) not null,
  strain int not null,
  bench_e1rm numeric(6,2) not null,
  squat_e1rm numeric(6,2) not null,
  deadlift_e1rm numeric(6,2) not null,
  pullup_e1rm numeric(6,2) not null,
  chest_sets int not null,
  back_sets int not null,
  legs_sets int not null,
  shoulders_sets int not null,
  arms_sets int not null,
  intensity_z1 int not null,
  intensity_z2 int not null,
  intensity_z3 int not null,
  intensity_z4 int not null,
  intensity_z5 int not null,
  push_pull_ratio numeric(5,2) not null,
  squat_hinge_ratio numeric(5,2) not null,
  upper_lower_ratio numeric(5,2) not null,
  specificity_share numeric(5,2) not null,
  adherence numeric(5,2) not null,
  weekly_hard_sets int not null,
  primary key (athlete_id, week_start)
);

create table if not exists daily_readiness (
  athlete_id text not null references athletes(id) on delete cascade,
  day date not null,
  score int not null,
  z_score numeric(5,2) not null,
  primary key (athlete_id, day)
);

create table if not exists same_load_drift_events (
  id text primary key,
  athlete_id text not null references athletes(id) on delete cascade,
  week_label text not null,
  label_uk text not null,
  value numeric(5,2) not null
);

create table if not exists warning_events (
  id text primary key,
  athlete_id text not null references athletes(id) on delete cascade,
  rule_id text not null references rules(id),
  title_uk text not null,
  severity text not null,
  confidence text not null,
  basis text not null,
  entity_label_uk text not null,
  trigger_summary_uk text not null,
  recommended_action_uk text not null,
  metric_snapshot jsonb not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists recommendation_events (
  id text primary key,
  athlete_id text not null references athletes(id) on delete cascade,
  rule_id text not null references rules(id),
  title_uk text not null,
  priority int not null,
  confidence text not null,
  basis text not null,
  scope text not null,
  action_summary_uk text not null,
  predicted_impact_uk text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists program_draft_days (
  id text primary key,
  athlete_id text not null references athletes(id) on delete cascade,
  source text not null,
  sequence int not null,
  day_code text not null,
  label_uk text not null,
  stress text not null,
  delta_uk text
);

create table if not exists program_draft_items (
  id text primary key,
  day_id text not null references program_draft_days(id) on delete cascade,
  sequence int not null,
  description_uk text not null
);

create index if not exists idx_weekly_metrics_athlete_week
  on weekly_metrics (athlete_id, week_start desc);

create index if not exists idx_daily_readiness_athlete_day
  on daily_readiness (athlete_id, day desc);

create index if not exists idx_warning_events_athlete_status
  on warning_events (athlete_id, status, severity);
