# GymAnalytics

Full-stack prototype for strength-training analytics.

## Stack

- Frontend: React 19, TypeScript, Vite, React Router, React Query, Framer Motion
- Backend: Fastify, Node.js, PostgreSQL, `pg`
- Local DB: PGlite (Postgres у Node, без Docker) — `npm run db:local`, дані в `.data/pglite`;
  або Docker Compose з PostgreSQL 16 — `npm run db:up`

## Implemented

- real Fastify API
- PostgreSQL migrations in `server/db/migrations/` (applied in order, tracked in `schema_migrations`)
- actual seed data in `server/db/seed.sql`
- exercise taxonomy tables and seeded variants
- seeded warning rules and recommendation rules
- seeded 8-week training block (plan + 31 sessions + readiness) in `server/db/seeds/trainingSeed.ts`
- metrics engine (`server/analytics/`): computes metrics from raw sets into `metric_values`
- rule evaluator (`server/analytics/rules.ts`): warnings, recommendations and program state from the metrics
- ukrainized dashboard UI
- overview, taxonomy, rule engine, pipeline, and builder pages

## Запис тренування з телефона (`/log`)

- Окремий легкий екран без аналітичної оболонки: план на сьогодні, самопочуття (5 дотиків),
  степпери ваги/повторів, RPE/RIR одним дотиком, таймер відпочинку, sRPE при завершенні.
- Офлайн: усе спершу зберігається на телефоні (localStorage), зміни йдуть у чергу й
  відправляються по порядку, коли є мережа. id створює клієнт, сервер робить upsert, тому
  повторна відправка безпечна.
- API: `GET /api/log/bootstrap`, `GET /api/log/planned/:id/prefill`,
  `GET /api/log/exercises/:key/history`, `GET /api/log/sessions/:id`,
  `PUT|DELETE /api/log/{sessions|session-exercises|sets}/:id`, `PUT /api/log/readiness/:date`.
- Відкрити з телефона в тій самій Wi-Fi: `npm run dev:phone`, далі `http://<IP-комп'ютера>:4317/log`
  (Windows може попросити дозволити Node.js у брандмауері). Без https не працюють
  "екран не гасне" та встановлення як застосунок; сам запис працює.

## Рушій метрик (`server/analytics/`)

- `compute.ts` — чисті формули (без БД): сесія / день / тиждень / мезоцикл; `engine.ts` —
  завантаження фактів, атомарний перезапис `metric_values`, відкладений перерахунок;
  `definitions.ts` — каталог метрик (формула, надійність, рівень) → `metric_definitions`;
  `overview.ts` — сторінка «Огляд» з `metric_values`.
- Коли рахується: наприкінці `db:seed`, вручну `npm run metrics:recompute [-- YYYY-MM-DD]`,
  і автоматично через ~3 с після запису з телефона (серія підходів дає один перерахунок).
- Принципи: %1RM рахується відносно найкращого e1RM за 42 дні *до* дати (без погляду в
  майбутнє); тренд сили — e1RM з урахуванням RIR лише для підходів з RIR ≤ 3; невідоме RPE
  не вважається нулем; monotony не рахує ще не прожиті дні поточного тижня.

## Рушій правил (`server/analytics/rules.ts`)

- Правила — дані в таблиці `rules` (`condition_json`: `all` / `any` / `not` / `metric` / `delta` / `count`;
  `action_json`: попередження, зміна обсягу / інтенсивності, cap відмови, стан програми, закріплені
  рекомендації).
- Імена метрик з DSL (`e1rm_main_lift`, `strain_percentile_12w`, `same_load_rpe_drift_ge_1_0`,
  `bad_main_lift_exposure`, `actual_top_set_rpe_delta`, `<code>_open`, `program_state`, …) розв'язуються
  з `metric_values`; будь-яка метрика каталогу працює напряму. Невідомі метрики друкуються при перерахунку.
- Історія відтворюється тиждень за тижнем (без погляду в майбутнє) з `cooldown_hours` і `repeat_policy`:
  `warning_events` / `recommendation_events` з датами відкриття і зняття, `program_states` — стан
  BUILD / HOLD / PIVOT / DELOAD на кожен тиждень і чому. Плановий deload-тиждень = DELOAD «за планом».
- Запускається разом з перерахунком метрик (seed, `metrics:recompute`, після запису з телефона).
- `GET /api/rules/history` — стан по тижнях і всі події; на сторінці «Правила» це вкладка «Історія рішень».
- **Пороги під атлета** — `athlete_rule_overrides` (`enabled` і `params`, формат у
  `server/analytics/overrides.ts`):
  `{"thresholds": {"<метрика з умови>": 2.5 | {"value", "op", "window", "compareTo"}}, "actions": {"<type>[:<target>]": -0.3}, "cooldown_hours", "severity", "priority"}`.
  Ключ, якого немає в правилі, або значення не того типу — помилка 422, і нічого не зберігається;
  якщо такі params уже в БД, правило працює з типовими значеннями, а перерахунок пише це в лог.
  Редактор — вкладка «Пороги атлета» на сторінці «Правила» (пороги, cooldown, увімкнення).
  `PUT` / `DELETE /api/rules/:id/override`; після збереження історія одразу перераховується.
- **Прийняти / відхилити** — `event_decisions`, прив'язані до детермінованого id події
  (`<rule_id>:<дата відкриття>`), тож рішення переживає перерахунок. Поки подія триває (і якщо вона
  перевідкрилась у межах cooldown), рішення діє; нова подія після паузи потребує нового рішення.
  Відхилене попередження лишається в історії, але не впливає на стан програми, на правила з
  `<code>_open` і не тримає свої закріплені рекомендації. `PUT` / `DELETE /api/events/:kind/:id/decision`.
- Перерахунки одного атлета виконуються по черзі: перерахунок після запису з телефона не перезапише
  свіжіше рішення тренера.

## Commands

Без Docker (PGlite, дані зберігаються в `.data/pglite`):

```bash
npm run db:local         # окремий термінал; або npm run dev:local = БД + API + web разом
npm run db:setup         # міграції + seed (seed також рахує метрики)
npm run dev
npm run db:local:wipe    # стерти локальну БД (спершу зупиніть db:local)
```

З Docker:

```bash
npm run db:up
npm run db:setup
npm run dev
```

`npm run metrics:recompute` — перерахувати метрики й правила вручну. Seed перезаписує тренувальні
дані демо-атлета.

## Ports

- frontend: `http://127.0.0.1:4317`
- backend: `http://127.0.0.1:4301`
- postgres: `127.0.0.1:54329`

## Notes

- Vite proxies `/api` to Fastify in dev mode
- backend defaults to `postgresql://postgres:postgres@127.0.0.1:54329/programanalyrics`
- if needed, copy `.env.example` to `.env` and override values

## Дослідницька частина

Сторінка «Методологія» (`/methodology`) показує дослідницьку основу: висновки, метрики з пошуком
і фільтром core/optional, формули, моделі періодизації, попередження, графіки, архітектуру, MVP і джерела.
Контент (джерела, формули, моделі періодизації, roadmap) лежить у
`src/domain/research/researchContent.ts`. Файли зі старого прототипу — у `docs/legacy-gymanalytics/`.
