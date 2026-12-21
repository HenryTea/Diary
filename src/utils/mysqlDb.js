import mysql from 'mysql2/promise';

const ENTRY_COLUMNS = `
  id,
  user_id,
  content,
  date,
  is_rich_text,
  is_shared,
  created_at,
  updated_at
`;

function mapEntry(entry) {
  if (!entry) return null;

  const isShared = Boolean(entry.is_shared);
  return {
    ...entry,
    is_rich_text: Boolean(entry.is_rich_text),
    is_shared: isShared,
    is_public: isShared
  };
}

function mapComment(comment) {
  return {
    ...comment,
    content: comment.comment_text
  };
}

export function createMysqlDb(databaseUrl, { cloudflare = false } = {}) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to connect to TiDB.');
  }

  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid MySQL connection URL.');
  }

  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  if (!url.hostname || !url.username || !url.password || !database) {
    throw new Error('DATABASE_URL must include a host, username, password, and database.');
  }

  const connectionOptions = {
    host: url.hostname,
    port: Number(url.port || 4000),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    charset: 'utf8mb4'
  };
  const pool = cloudflare ? null : mysql.createPool({
    ...connectionOptions,
    ssl: { rejectUnauthorized: true },
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 10,
    connectTimeout: 10000
  });

  async function execute(query, values = []) {
    if (pool) return pool.execute(query, values);

    const connection = await mysql.createConnection({
      ...connectionOptions,
      disableEval: true
    });

    try {
      return await connection.execute(query, values);
    } finally {
      await connection.end();
    }
  }

  return {
    async findUserByUsername(username) {
      const [rows] = await execute(
        'SELECT * FROM users WHERE username = ? LIMIT 1',
        [username]
      );
      return rows[0] || null;
    },

    async findUserByEmail(email) {
      const [rows] = await execute(
        'SELECT * FROM users WHERE email = ? LIMIT 1',
        [email]
      );
      return rows[0] || null;
    },

    async findUserById(id) {
      const [rows] = await execute(
        'SELECT * FROM users WHERE id = ? LIMIT 1',
        [id]
      );
      return rows[0] || null;
    },

    async createUser(userData) {
      const [result] = await execute(
        'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
        [userData.username, userData.email, userData.password_hash]
      );
      return this.findUserById(result.insertId);
    },

    async findUserByUsernameOrEmail(username, email) {
      const [rows] = await execute(
        'SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1',
        [username, email]
      );
      return rows[0] || null;
    },

    async resetUserPassword(email, username, passwordHash) {
      const [rows] = await execute(
        `SELECT id, username, email
         FROM users
         WHERE LOWER(email) = LOWER(?) AND LOWER(username) = LOWER(?)
         LIMIT 1`,
        [email, username]
      );
      const user = rows[0];
      if (!user) return null;

      await execute(
        'UPDATE users SET password_hash = ? WHERE id = ?',
        [passwordHash, user.id]
      );
      return user;
    },

    async searchUsers(query, excludedUserId, limit = 10) {
      const searchTerm = `%${query.toLowerCase().trim()}%`;
      const safeLimit = Math.max(1, Math.min(10, Math.trunc(Number(limit) || 10)));
      const [rows] = await execute(
        `SELECT id, username
         FROM users
         WHERE LOWER(username) LIKE ? AND id <> ?
         ORDER BY username
         LIMIT ${safeLimit}`,
        [searchTerm, excludedUserId]
      );
      return rows.map(user => ({
        ...user,
        display_name: user.username
      }));
    },

    async findEntriesByUserId(userId) {
      const [rows] = await execute(
        `SELECT ${ENTRY_COLUMNS}
         FROM entries
         WHERE user_id = ?`,
        [userId]
      );
      return rows.map(mapEntry);
    },

    async findEntryById(id) {
      const [rows] = await execute(
        `SELECT ${ENTRY_COLUMNS}
         FROM entries
         WHERE id = ?
         LIMIT 1`,
        [id]
      );
      return mapEntry(rows[0]);
    },

    async createEntry(entryData) {
      const isShared = Boolean(entryData.is_shared ?? entryData.is_public ?? false);
      const [result] = await execute(
        `INSERT INTO entries (user_id, content, is_rich_text, is_shared)
         VALUES (?, ?, ?, ?)`,
        [
          entryData.user_id,
          entryData.content ?? null,
          Boolean(entryData.is_rich_text),
          isShared
        ]
      );
      return this.findEntryById(result.insertId);
    },

    async updateEntry(id, updateData) {
      const assignments = [];
      const values = [];

      if (Object.hasOwn(updateData, 'content')) {
        assignments.push('content = ?');
        values.push(updateData.content);
      }
      if (Object.hasOwn(updateData, 'is_rich_text')) {
        assignments.push('is_rich_text = ?');
        values.push(Boolean(updateData.is_rich_text));
      }
      if (Object.hasOwn(updateData, 'is_shared') || Object.hasOwn(updateData, 'is_public')) {
        assignments.push('is_shared = ?');
        values.push(Boolean(updateData.is_shared ?? updateData.is_public));
      }
      if (Object.hasOwn(updateData, 'date')) {
        assignments.push('date = ?');
        values.push(updateData.date);
      }

      if (assignments.length === 0) return this.findEntryById(id);

      values.push(id);
      await execute(
        `UPDATE entries SET ${assignments.join(', ')} WHERE id = ?`,
        values
      );
      return this.findEntryById(id);
    },

    async deleteEntry(id) {
      const [result] = await execute(
        'DELETE FROM entries WHERE id = ?',
        [id]
      );
      return result.affectedRows > 0;
    },

    async getPublicEntries() {
      const [rows] = await execute(
        `SELECT ${ENTRY_COLUMNS}
         FROM entries
         WHERE is_shared = TRUE`
      );
      return rows.map(mapEntry);
    },

    async findLike(userId, entryId) {
      const [rows] = await execute(
        'SELECT * FROM likes WHERE user_id = ? AND entry_id = ? LIMIT 1',
        [userId, entryId]
      );
      return rows[0] || null;
    },

    async createLike(userId, entryId) {
      const [result] = await execute(
        'INSERT INTO likes (user_id, entry_id) VALUES (?, ?)',
        [userId, entryId]
      );
      const [rows] = await execute(
        'SELECT * FROM likes WHERE id = ? LIMIT 1',
        [result.insertId]
      );
      return rows[0] || null;
    },

    async deleteLike(userId, entryId) {
      const [result] = await execute(
        'DELETE FROM likes WHERE user_id = ? AND entry_id = ?',
        [userId, entryId]
      );
      return result.affectedRows > 0;
    },

    async countLikes(entryId) {
      const [rows] = await execute(
        'SELECT COUNT(*) AS count FROM likes WHERE entry_id = ?',
        [entryId]
      );
      return Number(rows[0].count);
    },

    async findCommentsByEntryId(entryId) {
      const [rows] = await execute(
        `SELECT id, user_id, entry_id, comment_text, created_at
         FROM comments
         WHERE entry_id = ?
         ORDER BY created_at ASC`,
        [entryId]
      );
      return rows.map(mapComment);
    },

    async createComment(commentData) {
      const commentText = commentData.content ?? commentData.comment_text;
      const [result] = await execute(
        'INSERT INTO comments (user_id, entry_id, comment_text) VALUES (?, ?, ?)',
        [commentData.user_id, commentData.entry_id, commentText]
      );
      const [rows] = await execute(
        `SELECT id, user_id, entry_id, comment_text, created_at
         FROM comments
         WHERE id = ?
         LIMIT 1`,
        [result.insertId]
      );
      return mapComment(rows[0]);
    },

    async updateComment(id, updateData) {
      const commentText = updateData.content ?? updateData.comment_text;
      if (commentText === undefined) return null;

      await execute(
        'UPDATE comments SET comment_text = ? WHERE id = ?',
        [commentText, id]
      );
      const [rows] = await execute(
        `SELECT id, user_id, entry_id, comment_text, created_at
         FROM comments
         WHERE id = ?
         LIMIT 1`,
        [id]
      );
      return rows[0] ? mapComment(rows[0]) : null;
    },

    async deleteComment(id) {
      const [result] = await execute(
        'DELETE FROM comments WHERE id = ?',
        [id]
      );
      return result.affectedRows > 0;
    },

    async healthCheck() {
      const [rows] = await execute(`
        SELECT
          (SELECT COUNT(*) FROM users) AS users,
          (SELECT COUNT(*) FROM entries) AS entries,
          (SELECT COUNT(*) FROM likes) AS likes,
          (SELECT COUNT(*) FROM comments) AS comments
      `);
      return {
        status: 'healthy',
        tables: {
          users: Number(rows[0].users),
          entries: Number(rows[0].entries),
          likes: Number(rows[0].likes),
          comments: Number(rows[0].comments)
        }
      };
    }
  };
}
