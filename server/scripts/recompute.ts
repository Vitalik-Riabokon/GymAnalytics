import { recomputeAll } from '../analytics/engine';
import { closePool, pool } from '../db/pool';

// Використання: npm run metrics:recompute [-- 2026-03-29]   (дата "сьогодні", за замовчуванням — реальна)
const asOf = process.argv[2];

recomputeAll(pool, asOf)
  .then((results) => {
    for (const r of results) console.log(`Metrics recomputed for ${r.athleteId}: ${r.rows} rows, ${r.warnings} warning events (${r.openWarnings} open), state ${r.state}, ${r.ms} ms.${r.unknownMetrics.length ? ` Unknown rule metrics: ${r.unknownMetrics.join(', ')}` : ''}`);
  })
  .catch((error) => {
    console.error('Recompute failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
