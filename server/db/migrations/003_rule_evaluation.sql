-- 003: результати рушія правил.
--
-- Події (попередження, рекомендації) і стан програми — похідні від метрик, як і
-- metric_values: рушій відтворює їх тиждень за тижнем по всій історії атлета.
-- id подій детерміновані ('<rule_id>:<opened_on>'), щоб майбутні дії користувача
-- (прийняти / відхилити) можна було прив'язати до тієї самої події після перерахунку.

alter table warning_events add column if not exists opened_on date;
alter table warning_events add column if not exists resolved_on date;
alter table warning_events add column if not exists last_seen_on date;
alter table warning_events add column if not exists warning_code text;
alter table warning_events add column if not exists entity_keys text[] not null default '{}';
alter table warning_events add column if not exists engine_version text;

alter table recommendation_events add column if not exists opened_on date;
alter table recommendation_events add column if not exists resolved_on date;
alter table recommendation_events add column if not exists last_seen_on date;
alter table recommendation_events add column if not exists recommendation_code text;
alter table recommendation_events add column if not exists actions jsonb not null default '[]'::jsonb;
alter table recommendation_events add column if not exists engine_version text;

create index if not exists idx_warning_events_open
  on warning_events (athlete_id, status, opened_on desc);
create index if not exists idx_recommendation_events_open
  on recommendation_events (athlete_id, status, opened_on desc);

-- Стан програми на кожен тиждень: BUILD / HOLD / PIVOT / DELOAD і чому.
create table if not exists program_states (
  athlete_id text not null references athletes(id) on delete cascade,
  week_start date not null,
  evaluated_on date not null,
  state text not null check (state in ('BUILD', 'HOLD', 'PIVOT', 'DELOAD')),
  source text not null check (source in ('rule', 'plan', 'default')),
  rule_id text references rules(id) on delete set null,
  reason_uk text not null,
  fired_rules text[] not null default '{}',
  engine_version text not null,
  primary key (athlete_id, week_start)
);
