import { randomUUID } from 'node:crypto';

export function countYesVotes(votes, admins) {
  let yesVotes = 0;
  for (const admin of admins) {
    if (votes[admin] === 'yes') yesVotes++;
  }
  return yesVotes;
}

export async function recordRuleVote(store, id, studentNumber, vote, admins) {
  while (true) {
    const suggestion = await store.get(id);
    if (!suggestion) return 'missing';
    if (suggestion.approved) return 'closed';

    const votes = JSON.parse(suggestion.votes);
    votes[studentNumber] = vote;
    const approved = countYesVotes(votes, admins) > admins.size / 2;
    // Retry if another vote was saved after we read the suggestion.
    if (await store.updateVotes(suggestion, JSON.stringify(votes), approved)) {
      return approved ? 'approved' : 'recorded';
    }
  }
}

export async function openGroundRulesStore(diskAllocated, database) {
  if (!diskAllocated) {
    const suggestions = new Map();
    return {
      list: () => [...suggestions.values()],
      get: (id) => suggestions.get(id),
      add(text) {
        const id = randomUUID();
        suggestions.set(id, { id, text, votes: '{}', approved: 0 });
      },
      updateVotes(suggestion, votes, approved) {
        if (suggestions.get(suggestion.id) !== suggestion) return false;
        suggestions.set(suggestion.id, { ...suggestion, votes, approved });
        return true;
      },
    };
  }

  if (!database) return null;
  const { pool, sqlite } = database;

  async function query(sql, ...values) {
    if (pool) {
      const { rows } = await pool.query(sql, values);
      return rows;
    }
    const bindings = Object.fromEntries(values.map((value, index) => [`$${index + 1}`, value]));
    return sqlite.prepare(sql).all(bindings);
  }

  await query(`
    CREATE TABLE IF NOT EXISTS ground_rule_suggestions (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      votes TEXT NOT NULL DEFAULT '{}',
      approved INTEGER NOT NULL DEFAULT 0
    )
  `);

  return {
    list: () => query('SELECT id, text, votes, approved FROM ground_rule_suggestions ORDER BY created_at, id'),
    async get(id) {
      const [suggestion] = await query('SELECT id, text, votes, approved FROM ground_rule_suggestions WHERE id = $1', id);
      return suggestion;
    },
    async add(text) {
      await query('INSERT INTO ground_rule_suggestions (id, text, created_at) VALUES ($1, $2, $3)', randomUUID(), text, new Date().toISOString());
    },
    async updateVotes(suggestion, votes, approved) {
      const rows = await query(`
        UPDATE ground_rule_suggestions SET votes = $1, approved = $2
        WHERE id = $3 AND votes = $4 AND approved = 0
        RETURNING id
      `, votes, Number(approved), suggestion.id, suggestion.votes);
      return rows.length > 0;
    },
  };
}
