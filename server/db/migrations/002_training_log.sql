-- 002: сирі дані тренувань, план (макро/мезо/мікро/сесія/підхід), readiness,
-- налаштування атлета і шар похідних метрик.
--
-- Принципи:
--  * "Правда" живе на рівні підходу (sets). Усі агрегати — похідні й перераховуються.
--  * Mobile/offline-first: id = uuid, який може згенерувати телефон ще без мережі;
--    повторна відправка того самого id = upsert (ідемпотентно). updated_at + deleted_at
--    (м'яке видалення) дають змогу робити інкрементальну синхронізацію.
--  * Невідоме ≠ нуль: якщо RPE/RIR не введено, ознаки "важкий підхід" і т.п. = null.

-- ---------------------------------------------------------------------------
-- Службове
-- ---------------------------------------------------------------------------

create or replace function touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Налаштування атлета (те, що впливає на розрахунки)
-- ---------------------------------------------------------------------------

create table if not exists athlete_settings (
  athlete_id text primary key references athletes(id) on delete cascade,
  unit_system text not null default 'kg' check (unit_system in ('kg', 'lb')),
  timezone text not null default 'Europe/Kyiv',
  week_starts_on smallint not null default 1 check (week_starts_on between 1 and 7), -- ISO: 1 = пн
  load_increment_kg numeric(4,2) not null default 2.5,
  e1rm_formula text not null default 'epley'
    check (e1rm_formula in ('epley', 'brzycki', 'lombardi', 'mayhew', 'oconner', 'wathan')),
  e1rm_max_reps smallint not null default 12,       -- вище цього e1RM не рахуємо (неточно)
  hard_set_max_rir numeric(3,1) not null default 3, -- "важкий підхід" = RIR <= цього
  updated_at timestamptz not null default now()
);

-- Перевизначення порогів правил під конкретного атлета/тренера.
create table if not exists athlete_rule_overrides (
  athlete_id text not null references athletes(id) on delete cascade,
  rule_id text not null references rules(id) on delete cascade,
  enabled boolean,
  params jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (athlete_id, rule_id)
);

-- Якорі сили: тестований 1RM, AMRAP, ручний ввід. Потрібні для %1RM-планування,
-- поки e1RM-історії ще мало.
create table if not exists strength_baselines (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null references athletes(id) on delete cascade,
  exercise_key text not null references exercises(key),
  measured_on date not null,
  load_kg numeric(6,2) not null check (load_kg > 0),
  reps smallint not null default 1 check (reps between 1 and 30),
  method text not null check (method in ('tested_1rm', 'amrap', 'rpe_based', 'manual')),
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_strength_baselines_lookup
  on strength_baselines (athlete_id, exercise_key, measured_on desc);

-- ---------------------------------------------------------------------------
-- План: макроцикл -> мезоцикл (блок) -> мікроцикл (тиждень) -> сесія -> вправа -> підхід
-- ---------------------------------------------------------------------------

create table if not exists macrocycles (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null references athletes(id) on delete cascade,
  name text not null,
  goal text not null,
  start_date date not null,
  end_date date,
  target_event_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists mesocycles (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null references athletes(id) on delete cascade,
  macrocycle_id uuid references macrocycles(id) on delete set null,
  sequence smallint not null default 1,
  name text not null,
  block_type text not null check (block_type in (
    'hypertrophy', 'accumulation', 'strength', 'intensification',
    'peaking', 'realization', 'deload', 'transition', 'general'
  )),
  periodization_model text not null check (periodization_model in (
    'linear', 'undulating', 'block', 'conjugate', 'wave', 'autoregulated', 'hybrid'
  )),
  start_date date not null,
  planned_weeks smallint not null check (planned_weeks between 1 and 26),
  goal text,
  status text not null default 'planned'
    check (status in ('planned', 'active', 'completed', 'abandoned')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists microcycles (
  id uuid primary key default gen_random_uuid(),
  mesocycle_id uuid not null references mesocycles(id) on delete cascade,
  week_index smallint not null check (week_index >= 1),
  start_date date not null,
  label text not null,
  focus text,
  is_deload boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mesocycle_id, week_index)
);

-- Цілі тижня в "довгому" форматі: будь-яка метрика × будь-який зріз,
-- без нових колонок під кожну вправу/м'яз.
create table if not exists microcycle_targets (
  microcycle_id uuid not null references microcycles(id) on delete cascade,
  scope_type text not null check (scope_type in ('total', 'exercise', 'family', 'muscle', 'pattern')),
  scope_key text not null default '',
  metric_key text not null,
  target_value numeric(10,2),
  min_value numeric(10,2),
  max_value numeric(10,2),
  primary key (microcycle_id, scope_type, scope_key, metric_key)
);

create table if not exists planned_sessions (
  id uuid primary key default gen_random_uuid(),
  microcycle_id uuid not null references microcycles(id) on delete cascade,
  day_index smallint not null check (day_index between 1 and 7),
  sequence smallint not null default 1,
  label text not null,
  stress_level text check (stress_level in ('low', 'medium', 'high')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists planned_exercises (
  id uuid primary key default gen_random_uuid(),
  planned_session_id uuid not null references planned_sessions(id) on delete cascade,
  exercise_key text not null references exercises(key),
  sequence smallint not null,
  superset_group text,
  prescription_mode text not null check (prescription_mode in (
    'percent_1rm', 'rpe', 'rir', 'fixed_load', 'hybrid'
  )),
  progression_rule jsonb, -- напр. {"type":"double_progression","reps":[6,8],"step_kg":2.5}
  notes text
);

create table if not exists planned_sets (
  id uuid primary key default gen_random_uuid(),
  planned_exercise_id uuid not null references planned_exercises(id) on delete cascade,
  set_index smallint not null check (set_index >= 1),
  set_role text not null default 'working'
    check (set_role in ('warmup', 'top', 'backoff', 'working', 'amrap', 'drop', 'cluster')),
  target_reps_min smallint check (target_reps_min between 1 and 50),
  target_reps_max smallint check (target_reps_max between 1 and 50),
  target_percent_1rm numeric(5,2) check (target_percent_1rm between 20 and 110),
  target_rpe numeric(3,1) check (target_rpe between 5 and 10),
  target_rir numeric(3,1) check (target_rir between 0 and 6),
  target_load_kg numeric(6,2),
  target_rest_sec smallint,
  unique (planned_exercise_id, set_index),
  check (target_reps_max is null or target_reps_min is null or target_reps_max >= target_reps_min)
);

-- ---------------------------------------------------------------------------
-- Факт: сесія -> вправа в сесії -> підхід
-- ---------------------------------------------------------------------------

create table if not exists training_sessions (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null references athletes(id) on delete cascade,
  planned_session_id uuid references planned_sessions(id) on delete set null,
  local_date date not null,           -- дата в часовому поясі атлета (для тижнів)
  started_at timestamptz,
  ended_at timestamptz,
  duration_min smallint check (duration_min between 1 and 600),
  session_rpe numeric(3,1) check (session_rpe between 0 and 10), -- CR-10, ~30 хв після сесії
  bodyweight_kg numeric(5,2),
  title text,
  status text not null default 'completed'
    check (status in ('in_progress', 'completed', 'abandoned')),
  source text not null default 'manual' check (source in ('manual', 'import', 'seed')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ended_at is null or started_at is null or ended_at >= started_at)
);

create table if not exists session_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references training_sessions(id) on delete cascade,
  exercise_key text not null references exercises(key),
  planned_exercise_id uuid references planned_exercises(id) on delete set null,
  sequence smallint not null,
  superset_group text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists training_sets (
  id uuid primary key default gen_random_uuid(),
  session_exercise_id uuid not null references session_exercises(id) on delete cascade,
  planned_set_id uuid references planned_sets(id) on delete set null,
  set_index smallint not null check (set_index >= 1),
  set_role text not null default 'working'
    check (set_role in ('warmup', 'top', 'backoff', 'working', 'amrap', 'drop', 'cluster')),
  -- load_kg трактується згідно exercises.load_model:
  --   external_total            -> загальна вага снаряда
  --   external_per_side         -> вага в одній руці / на одну сторону
  --   bodyweight_plus_external  -> додаткова вага (пояс, жилет)
  --   assisted_bodyweight       -> вага асистенції (віднімається)
  --   machine_stack             -> число на стеку (порівнюване лише в межах тренажера)
  load_kg numeric(6,2) not null default 0 check (load_kg >= 0),
  reps smallint not null check (reps between 0 and 100),
  rpe numeric(3,1) check (rpe between 1 and 10),
  rir numeric(3,1) check (rir between 0 and 10),
  reached_failure boolean not null default false,
  side text not null default 'both' check (side in ('both', 'left', 'right')),
  tempo text,
  rest_before_sec smallint check (rest_before_sec between 0 and 3600),
  mean_velocity_mps numeric(4,2), -- опційно, VBT
  is_completed boolean not null default true,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists readiness_checkins (
  id uuid primary key default gen_random_uuid(),
  athlete_id text not null references athletes(id) on delete cascade,
  local_date date not null,
  recorded_at timestamptz not null default now(),
  -- Шкали 1..5, де 5 = краще (для soreness/stress 5 = мінімальні). Так композит
  -- рахується простим середнім без інверсій.
  sleep_quality smallint check (sleep_quality between 1 and 5),
  sleep_hours numeric(3,1) check (sleep_hours between 0 and 16),
  energy smallint check (energy between 1 and 5),
  soreness smallint check (soreness between 1 and 5),
  stress smallint check (stress between 1 and 5),
  motivation smallint check (motivation between 1 and 5),
  resting_hr smallint check (resting_hr between 25 and 150),
  hrv_rmssd_ms numeric(5,1),
  bodyweight_kg numeric(5,2),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (athlete_id, local_date)
);

-- ---------------------------------------------------------------------------
-- Похідні метрики (результат роботи аналітичного рушія)
-- ---------------------------------------------------------------------------

create table if not exists metric_definitions (
  key text primary key,
  name_uk text not null,
  unit text not null,
  levels text[] not null,          -- set / exercise / session / week / mesocycle / rolling
  formula text not null,
  basis text not null check (basis in ('evidence_backed', 'practice_backed', 'heuristic_only')),
  tier text not null check (tier in ('core', 'optional', 'experimental')),
  description_uk text not null
);

create table if not exists metric_values (
  athlete_id text not null references athletes(id) on delete cascade,
  period_type text not null check (period_type in (
    'session', 'day', 'week', 'mesocycle', 'rolling_7d', 'rolling_28d'
  )),
  period_key text not null,        -- uuid сесії / дата / '2026-W06' / uuid блоку
  period_start date not null,
  scope_type text not null default 'total'
    check (scope_type in ('total', 'exercise', 'family', 'muscle', 'pattern')),
  scope_key text not null default '',
  metric_key text not null references metric_definitions(key),
  value numeric(12,3),
  engine_version text not null,
  computed_at timestamptz not null default now(),
  primary key (athlete_id, period_type, period_key, scope_type, scope_key, metric_key)
);

-- ---------------------------------------------------------------------------
-- Індекси
-- ---------------------------------------------------------------------------

create index if not exists idx_sessions_athlete_date
  on training_sessions (athlete_id, local_date desc) where deleted_at is null;
create index if not exists idx_sessions_sync
  on training_sessions (athlete_id, updated_at);
create index if not exists idx_session_exercises_session
  on session_exercises (session_id, sequence);
create index if not exists idx_session_exercises_exercise
  on session_exercises (exercise_key);
create index if not exists idx_sets_session_exercise
  on training_sets (session_exercise_id, set_index);
create index if not exists idx_sets_sync
  on training_sets (updated_at);
create index if not exists idx_readiness_athlete_date
  on readiness_checkins (athlete_id, local_date desc);
create index if not exists idx_mesocycles_athlete
  on mesocycles (athlete_id, start_date desc);
create index if not exists idx_metric_values_series
  on metric_values (athlete_id, metric_key, period_type, scope_type, scope_key, period_start);

-- ---------------------------------------------------------------------------
-- Тригери updated_at
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'athlete_settings', 'athlete_rule_overrides', 'macrocycles', 'mesocycles', 'microcycles',
    'planned_sessions', 'training_sessions', 'session_exercises', 'training_sets',
    'readiness_checkins'
  ]
  loop
    execute format('drop trigger if exists trg_%1$s_touch on %1$s', t);
    execute format(
      'create trigger trg_%1$s_touch before update on %1$s
         for each row execute function touch_updated_at()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Представлення: один рядок = один підхід з усім контекстом і базовими розрахунками
-- ---------------------------------------------------------------------------

create or replace view v_set_facts as
with base as (
  select
    s.athlete_id,
    s.id as session_id,
    s.local_date,
    s.planned_session_id,
    se.id as session_exercise_id,
    se.exercise_key,
    e.family_key,
    e.canonical_exercise_key,
    e.load_model,
    e.laterality,
    e.supports_e1rm,
    ts.id as set_id,
    ts.planned_set_id,
    ts.set_index,
    ts.set_role,
    ts.reps,
    ts.load_kg,
    ts.rpe,
    ts.rir,
    ts.reached_failure,
    ts.side,
    ts.rest_before_sec,
    coalesce(st.week_starts_on, 1) as week_starts_on,
    coalesce(st.e1rm_max_reps, 12) as e1rm_max_reps,
    coalesce(st.hard_set_max_rir, 3) as hard_set_max_rir,
    -- Вага тіла: з сесії, інакше з профілю
    coalesce(s.bodyweight_kg, a.bodyweight_kg) as bodyweight_kg,
    coalesce(e.bodyweight_coeff, 1.0) as bodyweight_coeff,
    -- Оцінка RIR: введений RIR, інакше з RPE (RIR ≈ 10 − RPE), інакше 0 при відмові
    case
      when ts.rir is not null then ts.rir
      when ts.rpe is not null then greatest(0, 10 - ts.rpe)
      when ts.reached_failure then 0
      else null
    end as est_rir
  from training_sets ts
  join session_exercises se on se.id = ts.session_exercise_id and se.deleted_at is null
  join training_sessions s on s.id = se.session_id and s.deleted_at is null
  join exercises e on e.key = se.exercise_key
  join athletes a on a.id = s.athlete_id
  left join athlete_settings st on st.athlete_id = s.athlete_id
  where ts.deleted_at is null
    and ts.is_completed
    and s.status <> 'abandoned'
),
loaded as (
  select
    b.*,
    case b.load_model
      when 'external_total' then b.load_kg
      when 'external_per_side' then
        case when b.laterality = 'bilateral' then b.load_kg * 2 else b.load_kg end
      when 'bodyweight_plus_external' then b.bodyweight_kg * b.bodyweight_coeff + b.load_kg
      when 'assisted_bodyweight' then greatest(0, b.bodyweight_kg * b.bodyweight_coeff - b.load_kg)
      else b.load_kg
    end as system_load_kg
  from base b
)
select
  l.*,
  (l.local_date - ((extract(isodow from l.local_date)::int - l.week_starts_on + 7) % 7))::date
    as week_start,
  (l.set_role <> 'warmup') as is_working,
  l.reps * l.system_load_kg as volume_load_kg,
  case
    when l.set_role = 'warmup' then false
    when l.est_rir is null then null
    else l.est_rir <= l.hard_set_max_rir
  end as is_hard_set,
  -- e1RM (Epley) по фактичних повтореннях
  case
    when l.supports_e1rm and l.set_role <> 'warmup' and l.reps between 1 and l.e1rm_max_reps
      then case when l.reps = 1 then l.system_load_kg
                else l.system_load_kg * (1 + l.reps / 30.0) end
  end as e1rm_epley,
  -- e1RM з урахуванням запасу: повтори до відмови = reps + RIR (RIR-based RPE scale).
  -- Лише для підходів з RIR <= 3: далеко від відмови оцінка RIR ненадійна, і легкі
  -- (напр. deload) підходи інакше штучно "обвалюють" тренд сили.
  case
    when l.supports_e1rm and l.set_role <> 'warmup' and l.est_rir is not null
         and l.est_rir <= 3
         and (l.reps + l.est_rir) between 1 and l.e1rm_max_reps
      then case when l.reps + l.est_rir = 1 then l.system_load_kg
                else l.system_load_kg * (1 + (l.reps + l.est_rir) / 30.0) end
  end as e1rm_rir_adjusted
from loaded l;

-- Дробові підходи по м'язах: кожен робочий підхід × коефіцієнт участі м'яза.
create or replace view v_set_muscle_credit as
select
  f.athlete_id,
  f.session_id,
  f.local_date,
  f.week_start,
  f.set_id,
  m.muscle_key,
  m.role,
  m.coeff as set_credit,
  f.volume_load_kg * m.coeff as volume_load_credit_kg,
  case when f.is_hard_set then m.coeff when f.is_hard_set = false then 0 end as hard_set_credit
from v_set_facts f
join exercise_muscle_map m on m.exercise_key = f.exercise_key
where f.is_working;

-- Те саме по рухових патернах.
create or replace view v_set_pattern_credit as
select
  f.athlete_id,
  f.session_id,
  f.local_date,
  f.week_start,
  f.set_id,
  p.pattern_key,
  p.role,
  p.coeff as set_credit,
  f.volume_load_kg * p.coeff as volume_load_credit_kg,
  case when f.is_hard_set then p.coeff when f.is_hard_set = false then 0 end as hard_set_credit
from v_set_facts f
join exercise_pattern_map p on p.exercise_key = f.exercise_key
where f.is_working;

-- План проти факту на рівні підходу (для автрегуляції: "топ-сет важчий за план").
create or replace view v_set_plan_vs_actual as
select
  f.athlete_id,
  f.session_id,
  f.local_date,
  f.exercise_key,
  f.set_id,
  f.set_role,
  ps.target_reps_min,
  ps.target_reps_max,
  ps.target_rpe,
  ps.target_rir,
  ps.target_percent_1rm,
  ps.target_load_kg,
  f.reps,
  f.system_load_kg,
  f.rpe,
  f.est_rir,
  f.rpe - ps.target_rpe as rpe_delta,
  f.est_rir - ps.target_rir as rir_delta,
  case
    when ps.target_reps_min is null then null
    when f.reps < ps.target_reps_min then 'below'
    when ps.target_reps_max is not null and f.reps > ps.target_reps_max then 'above'
    else 'within'
  end as reps_vs_target
from v_set_facts f
join planned_sets ps on ps.id = f.planned_set_id;
