import * as Y from 'yjs';

export function createPersistence(pool) {
  return {
    async loadState(documentName) {
      const noteId = Number(documentName);
      if (!Number.isInteger(noteId) || noteId <= 0) return null;
      const [rows] = await pool.execute(
        'SELECT state FROM note_yjs_states WHERE note_id = ?',
        [noteId]
      );
      if (!rows.length || !rows[0].state) return null;
      return new Uint8Array(rows[0].state);
    },

    async storeState(documentName, document) {
      const noteId = Number(documentName);
      if (!Number.isInteger(noteId) || noteId <= 0) return;
      const update = Y.encodeStateAsUpdate(document);
      await pool.execute(
        `INSERT INTO note_yjs_states (note_id, state) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE state = VALUES(state), updated_at = NOW()`,
        [noteId, Buffer.from(update)]
      );
    },
  };
}
