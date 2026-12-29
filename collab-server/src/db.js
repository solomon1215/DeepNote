import mysql from 'mysql2/promise';

export function createDbPool(dbConfig) {
  return mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    user: dbConfig.user,
    password: dbConfig.password,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    timezone: '+08:00',
  });
}

export async function canAccessNote(pool, noteId, userId) {
  const permission = await getNotePermission(pool, noteId, userId);
  return permission !== null;
}

/**
 * 返回用户在笔记上的角色：OWNER / ADMIN / EDIT / VIEW，无权限返回 null。
 */
export async function getNotePermission(pool, noteId, userId) {
  const [notes] = await pool.execute(
    'SELECT author_id FROM notes WHERE id = ? AND is_deleted = 0 LIMIT 1',
    [noteId]
  );
  if (!notes.length) return null;
  if (Number(notes[0].author_id) === Number(userId)) return 'OWNER';

  const [collabs] = await pool.execute(
    'SELECT permission FROM note_collaborators WHERE note_id = ? AND user_id = ? LIMIT 1',
    [noteId, userId]
  );
  if (!collabs.length) return null;
  return (collabs[0].permission || 'EDIT').toUpperCase();
}
