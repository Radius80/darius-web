const selectComments = 'SELECT body AS text, created_at AS "createdAt", author_name AS author FROM comments ORDER BY created_at, id';

function createTable(idType) {
  return `CREATE TABLE IF NOT EXISTS comments (
    id ${idType} PRIMARY KEY,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    author_name TEXT
  )`;
}

export async function openCommentsStore(diskAllocated, database) {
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

  if (!database) return null;
  const { pool, sqlite } = database;
  if (pool) {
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

  sqlite.exec('BEGIN IMMEDIATE');
  try {
    sqlite.exec(createTable('INTEGER'));
    const columns = sqlite.prepare('PRAGMA table_info(comments)').all();
    if (!columns.some((column) => column.name === 'author_name')) {
      sqlite.exec('ALTER TABLE comments ADD COLUMN author_name TEXT');
    }
    sqlite.exec('COMMIT');
  } catch (error) {
    sqlite.close();
    throw error;
  }

  const list = sqlite.prepare(selectComments);
  const insert = sqlite.prepare('INSERT INTO comments (body, created_at, author_name) VALUES (?, ?, ?)');
  return {
    list: () => list.all(),
    add: ({ text, createdAt, author }) => insert.run(text, createdAt, author),
  };
}
