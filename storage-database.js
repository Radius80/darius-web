import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function openPersistentDatabase() {
  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
    });
    pool.on('error', (error) => console.error('PostgreSQL connection error:', error));
    return { pool };
  }

  // Render's default filesystem can lose its contents when the service stops.
  if (process.env.RENDER === 'true' && !process.env.COMMENTS_DB_PATH) {
    return null;
  }

  const path = process.env.COMMENTS_DB_PATH
    || fileURLToPath(new URL('./data/comments.sqlite', import.meta.url));
  await mkdir(dirname(path), { recursive: true });
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA busy_timeout = 5000');
  return { sqlite };
}
