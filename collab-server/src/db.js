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
  const [rows] = await pool.execute(
    `SELECT 1 FROM notes
     WHERE id = ? AND is_deleted = 0
       AND (author_id = ? OR EXISTS (
           SELECT 1 FROM note_collaborators WHERE note_id = ? AND user_id = ?
       ))
     LIMIT 1`,
    [noteId, userId, noteId, userId]
  );
  return rows.length > 0;
}
