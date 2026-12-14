import 'dotenv/config';
import { Pool } from 'pg';

export const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:54329/programanalyrics';

export const API_PORT = Number(process.env.API_PORT ?? 4301);

export const pool = new Pool({
  connectionString: DATABASE_URL,
});

export async function closePool() {
  await pool.end();
}
