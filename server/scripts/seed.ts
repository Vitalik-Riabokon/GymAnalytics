import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { closePool, pool } from '../db/pool';
import { upsertMetricDefinitions } from '../analytics/definitions';
import { recomputeAll } from '../analytics/engine';
import { seedTraining } from '../db/seeds/trainingSeed';

async function seed() {
  // Атлети каскадно тягнуть за собою весь план, тренування, readiness і метрики,
  // тому довідники (вправи, правила) після цього можна безпечно перезалити.
  await pool.query('delete from athletes');

  const seedPath = join(process.cwd(), 'server', 'db', 'seed.sql');
  const sql = await readFile(seedPath, 'utf8');
  await pool.query(sql);
  console.log('Reference + legacy seed applied.');

  const client = await pool.connect();
  try {
    await client.query('begin');
    await upsertMetricDefinitions(client);
    const stats = await seedTraining(client);
    await client.query('commit');
    console.log(
      `Training seed applied: ${stats.sessionCount} sessions, ${stats.setCount} sets, ${stats.readinessCount} readiness check-ins.`,
    );
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }

  for (const r of await recomputeAll(pool)) {
    console.log(`Metrics computed for ${r.athleteId}: ${r.rows} rows, ${r.warnings} warning events (${r.openWarnings} open), state ${r.state}, ${r.ms} ms.${r.unknownMetrics.length ? ` Unknown rule metrics: ${r.unknownMetrics.join(', ')}` : ''}`);
  }
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
