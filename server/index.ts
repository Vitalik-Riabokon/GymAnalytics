import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import cors from '@fastify/cors';
import Fastify from 'fastify';
import { buildOverview } from './analytics/overview';
import { API_PORT, closePool, pool } from './db/pool';
import { registerLogRoutes } from './routes/log';
import { registerRuleRoutes } from './routes/rules';

const app = Fastify({ logger: true });

const rangeWindowMap: Record<string, number> = {
  '7d': 4,
  '28d': 6,
  '12w': 8,
  block: 8,
  macro: 8,
};

const cadenceStages = [
  {
    cadence: 'Live при збереженні сету',
    basis: 'practice_backed',
    metrics: [
      'effective_system_load_kg',
      'external_volume_load',
      'system_volume_load',
      'hard_set_flag',
      'e1rm_candidate_kg',
      'percent_e1rm',
    ],
  },
  {
    cadence: 'При завершенні сесії',
    basis: 'practice_backed',
    metrics: [
      'same_load_rpe_drift',
      'session_srpe_load',
      'set_to_set_fatigue',
      'session_totals',
    ],
  },
  {
    cadence: 'Перерахунок (~3 с після запису)',
    basis: 'practice_backed',
    metrics: [
      'readiness_score',
      'readiness_z',
      'weekly_muscle_hard_sets',
      'monotony',
      'strain',
      'e1rm_slope_28d',
    ],
  },
  {
    cadence: 'Рушій правил (тиждень за тижнем)',
    basis: 'practice_backed',
    metrics: ['adherence', 'specificity_share', 'program_state', 'recommendations'],
  },
];

app.register(cors, {
  origin: true,
});

app.get('/health', async () => {
  const result = await pool.query('select now() as now');
  return { ok: true, now: result.rows[0]?.now };
});

app.get('/api/overview', async (request) => {
  const query = request.query as { range?: string; focusLift?: string };
  return buildOverview(pool, 'athlete_demo', {
    window: rangeWindowMap[query.range ?? '28d'] ?? 6,
    focusLift: query.focusLift ?? 'all',
  });
});

app.get('/api/taxonomy', async () => {
  const result = await pool.query(
    `
      select
        e.key,
        e.name_uk,
        e.family_key,
        e.compare_scope,
        e.load_model,
        e.basis,
        coalesce(
          jsonb_agg(distinct jsonb_build_object(
            'muscleKey', em.muscle_key,
            'coeff', em.coeff,
            'role', em.role
          )) filter (where em.muscle_key is not null),
          '[]'::jsonb
        ) as muscles,
        coalesce(
          jsonb_agg(distinct jsonb_build_object(
            'patternKey', ep.pattern_key,
            'coeff', ep.coeff,
            'role', ep.role
          )) filter (where ep.pattern_key is not null),
          '[]'::jsonb
        ) as patterns
      from exercises e
      left join exercise_muscle_map em on em.exercise_key = e.key
      left join exercise_pattern_map ep on ep.exercise_key = e.key
      group by e.key, e.name_uk, e.family_key, e.compare_scope, e.load_model, e.basis
      order by e.name_uk asc
    `,
  );

  return { exercises: result.rows };
});

app.get('/api/program-draft', async () => {
  const daysResult = await pool.query(
    `
      select id, source, sequence, day_code, label_uk, stress, delta_uk
      from program_draft_days
      where athlete_id = 'athlete_demo'
      order by source asc, sequence asc
    `,
  );

  const itemsResult = await pool.query(
    `
      select day_id, sequence, description_uk
      from program_draft_items
      order by day_id asc, sequence asc
    `,
  );

  const itemsByDay = new Map<string, string[]>();

  itemsResult.rows.forEach((row) => {
    const current = itemsByDay.get(row.day_id) ?? [];
    current.push(row.description_uk);
    itemsByDay.set(row.day_id, current);
  });

  const current = daysResult.rows
    .filter((row) => row.source === 'current')
    .map((row) => ({
      day: row.day_code,
      label: row.label_uk,
      stress: row.stress,
      delta: row.delta_uk,
      exercises: itemsByDay.get(row.id) ?? [],
    }));

  const next = daysResult.rows
    .filter((row) => row.source === 'next')
    .map((row) => ({
      day: row.day_code,
      label: row.label_uk,
      stress: row.stress,
      delta: row.delta_uk,
      exercises: itemsByDay.get(row.id) ?? [],
    }));

  return { current, next };
});

app.get('/api/pipeline', async () => {
  const migrationsDir = join(process.cwd(), 'server', 'db', 'migrations');
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
  const schemaSections = await Promise.all(
    files.map(async (file) => ({
      title: `Міграція ${file}`,
      code: await readFile(join(migrationsDir, file), 'utf8'),
    })),
  );

  return {
    cadences: cadenceStages,
    schemaSections,
  };
});

const start = async () => {
  try {
    await registerLogRoutes(app, pool);
    await registerRuleRoutes(app, pool);
    await app.listen({ host: '127.0.0.1', port: API_PORT });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

void start();

const shutdown = async () => {
  await app.close();
  await closePool();
};

process.on('SIGINT', () => {
  void shutdown().finally(() => process.exit(0));
});

process.on('SIGTERM', () => {
  void shutdown().finally(() => process.exit(0));
});
