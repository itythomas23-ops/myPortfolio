import { createPool, runMigrations } from '../database.js';

const pool = createPool();
try {
  await runMigrations(pool);
  console.log('Database migrations are up to date.');
} finally {
  await pool.end();
}
