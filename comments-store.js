import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const selectComments = 'SELECT body AS text, created_at AS "createdAt", author_name AS author FROM comments ORDER BY created_at, id';

function createTable(idType) {
  return `CREATE TABLE IF NOT EXISTS comments (
    id ${idType} PRIMARY KEY,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    author_name TEXT
  )`;
}

export async function openCommentsStore(diskAllocated) {
  if (!diskAllocated) {
    const comments = [];
    const maxTemporaryComments = 500;
    return {
      list: () => comments,
      add(comment) {
        if (comments.length === maxTemporaryComments) {
          comments.shift();
        }
        comments.push(comment);
      },
    };
  }

  if (process.env.DATABASE_URL) {
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
    });
    pool.on('error', (error) => console.error('PostgreSQL connection error:', error));
    await pool.query(createTable('BIGINT GENERATED ALWAYS AS IDENTITY'));
    await pool.query('ALTER TABLE comments ADD COLUMN IF NOT EXISTS author_name TEXT');

    return {
      async list() {
        const { rows } = await pool.query(selectComments);
        return rows;
      },
      async add({ text, createdAt, author }) {
        await pool.query('INSERT INTO comments (body, created_at, author_name) VALUES ($1, $2, $3)', [text, createdAt, author]);
      },
    };
  }

  // Render's default filesystem can lose its contents when the service stops.
  if (process.env.RENDER === 'true' && !process.env.COMMENTS_DB_PATH) {
    return null;
  }

  const path = process.env.COMMENTS_DB_PATH
    || fileURLToPath(new URL('./data/comments.sqlite', import.meta.url));
  await mkdir(dirname(path), { recursive: true });
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(path);
  database.exec('PRAGMA busy_timeout = 5000');
  database.exec('BEGIN IMMEDIATE');
  try {
    database.exec(createTable('INTEGER'));
    const columns = database.prepare('PRAGMA table_info(comments)').all();
    if (!columns.some((column) => column.name === 'author_name')) {
      database.exec('ALTER TABLE comments ADD COLUMN author_name TEXT');
    }
    database.exec('COMMIT');
  } catch (error) {
    database.close();
    throw error;
  }

  const list = database.prepare(selectComments);
  const insert = database.prepare('INSERT INTO comments (body, created_at, author_name) VALUES (?, ?, ?)');
  return {
    list: () => list.all(),
    add: ({ text, createdAt, author }) => insert.run(text, createdAt, author),
  };
}
