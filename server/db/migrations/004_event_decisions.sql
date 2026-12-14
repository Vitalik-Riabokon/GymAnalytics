-- Рішення тренера/атлета щодо подій рушія правил + персональні пороги.
--
-- warning_events / recommendation_events перезаписуються при кожному перерахунку,
-- тому рішення живуть в окремій таблиці й прив'язані до детермінованого id події
-- ('<rule_id>:<дата відкриття>' або '<rule_id>~<код>:<дата>'). Поки подія триває
-- (і навіть якщо вона перевідкрилась у межах cooldown), id той самий — рішення
-- залишається. Нова подія після паузи отримує новий id і потребує нового рішення.

-- id подій унікальні лише в межах атлета
alter table warning_events drop constraint if exists warning_events_pkey;
alter table warning_events add primary key (athlete_id, id);
alter table recommendation_events drop constraint if exists recommendation_events_pkey;
alter table recommendation_events add primary key (athlete_id, id);

create table if not exists event_decisions (
  athlete_id text not null references athletes(id) on delete cascade,
  event_kind text not null check (event_kind in ('warning', 'recommendation')),
  event_id text not null,
  -- accepted: попередження прийняте до уваги / рекомендацію виконуємо;
  -- dismissed: тренер не погоджується. Відхилене попередження не впливає
  -- на стан програми і на правила, що читають відкриті попередження.
  decision text not null check (decision in ('accepted', 'dismissed')),
  note text,
  decided_at timestamptz not null default now(),
  primary key (athlete_id, event_kind, event_id)
);

-- params перевизначення правил тепер застосовуються рушієм; формат описано в
-- server/analytics/overrides.ts. Порожній об'єкт = типові пороги.
comment on column athlete_rule_overrides.params is
  'Персональні пороги: {"thresholds": {"<metric>": value | {value, op, window, compareTo}}, "actions": {"<type>[:<target>]": number}, "cooldown_hours", "severity", "priority"}';
