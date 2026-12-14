import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { closePool, pool } from '../db/pool';

const MIGRATIONS_DIR = join(process.cwd(), 'server', 'db', 'migrations');

async function listMigrationFiles() {
  const files = await readdir(MIGRATIONS_DIR);
  return files.filter((file) => /^\d{3}_.+\.sql$/.test(file)).sort();
}

async function migrate() {
  await pool.query(`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const applied = new Set(
    (await pool.query<{ name: string }>('select name from schema_migrations')).rows.map(
      (row) => row.name,
    ),
  );

  const files = await listMigrationFiles();
  let count = 0;

  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }

    const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();

    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('insert into schema_migrations (name) values ($1)', [file]);
      await client.query('commit');
      console.log(`Applied ${file}`);
      count += 1;
    } catch (error) {
      await client.query('rollback');
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
    } finally {
      client.release();
    }
  }

  console.log(count === 0 ? 'Schema is up to date.' : `Applied ${count} migration(s).`);
}

migrate()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
