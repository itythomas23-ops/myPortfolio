import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const ROOT = dirname(fileURLToPath(import.meta.url));

export function createPool(connectionString = process.env.DATABASE_URL) {
  if (typeof connectionString !== 'string' || !connectionString.trim()) {
    throw new Error('Set DATABASE_URL to the Supabase PostgreSQL connection string.');
  }

  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: true },
    max: 10,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000
  });
  pool.on('error', (error) => {
    console.error('Unexpected idle PostgreSQL client error.', error.message);
  });
  return pool;
}

export async function runMigrations(pool, migrationsDirectory = join(ROOT, 'migrations')) {
  const filenames = (await readdir(migrationsDirectory))
    .filter((filename) => /^\d+_[a-z0-9_-]+\.sql$/i.test(filename))
    .sort();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await client.query('ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY');

    for (const filename of filenames) {
      const applied = await client.query(
        'SELECT 1 FROM public.schema_migrations WHERE filename = $1',
        [filename]
      );
      if (applied.rowCount) continue;

      const sql = await readFile(join(migrationsDirectory, filename), 'utf8');
      await client.query(sql);
      await client.query(
        'INSERT INTO public.schema_migrations (filename) VALUES ($1)',
        [filename]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
