import * as Y from 'yjs';
import { serializeDocToHtml } from './htmlSnapshot.js';
import { serializeSheetToJson } from './sheetSnapshot.js';
import { htmlToPlainText, sheetJsonToPlainText } from './plainText.js';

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

    /**
     * 落盘 CRDT 二进制状态，并在同一数据库事务内回写派生的 notes.content HTML 快照与标题，
     * 保证 note_yjs_states 与 notes.content 由同一版本 Y.Doc 产出，避免两端各自写入造成长期不一致。
     * 电子表格（spreadsheet）的 notes.content 为从权威 Y.Doc 派生的规范化工作簿 JSON，
     * 与 note_yjs_states 在同一事务写入；未初始化 Yjs 行列的表格不覆盖既有 content。
     */
    async storeState(documentName, document) {
      const noteId = Number(documentName);
      if (!Number.isInteger(noteId) || noteId <= 0) return;
      const update = Y.encodeStateAsUpdate(document);
      const fragment = document.getXmlFragment('default');
      const metaTitle = document.getMap('meta').get('title');

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        // updated_at 由 JS 侧传参：MySQL 容器默认 UTC 会话，SQL NOW() 会比北京时间早 8 小时，
        // 导致前端相对时间显示成「8 小时前」。mysql2 传 Date 默认按本机时区（东八区）序列化，
        // 与 Java 侧（JDBC 连接串东八区）写入口径一致。
        const now = new Date();
        await conn.execute(
          `INSERT INTO note_yjs_states (note_id, state) VALUES (?, ?)
           ON DUPLICATE KEY UPDATE state = VALUES(state), updated_at = ?`,
          [noteId, Buffer.from(update), now]
        );

        const [rows] = await conn.execute('SELECT note_type FROM notes WHERE id = ? LIMIT 1', [noteId]);
        if (rows.length && rows[0].note_type === 'spreadsheet') {
          const sheetJson = serializeSheetToJson(document);
          const plainText = sheetJson !== null ? sheetJsonToPlainText(sheetJson) : null;
          const title = typeof metaTitle === 'string' && metaTitle.trim() ? metaTitle : null;
          if (sheetJson !== null || title !== null) {
            await conn.execute(
              `UPDATE notes SET
                 content = IF(? IS NOT NULL, ?, content),
                 content_text = IF(? IS NOT NULL, ?, content_text),
                 title = IF(? IS NOT NULL, ?, title),
                 updated_at = ?
               WHERE id = ?`,
              [sheetJson, sheetJson, plainText, plainText, title, title, now, noteId]
            );
          }
        } else if (rows.length) {
          const hasContent = fragment.length > 0;
          const html = hasContent ? serializeDocToHtml(document, 'default') : null;
          const plainText = html !== null ? htmlToPlainText(html) : null;
          const title = typeof metaTitle === 'string' && metaTitle.trim() ? metaTitle : null;
          if (html !== null || title !== null) {
            await conn.execute(
              `UPDATE notes SET
                 content = IF(? IS NOT NULL, ?, content),
                 content_text = IF(? IS NOT NULL, ?, content_text),
                 title = IF(? IS NOT NULL, ?, title),
                 updated_at = ?
               WHERE id = ?`,
              [html, html, plainText, plainText, title, title, now, noteId]
            );
          }
        }

        await conn.commit();
      } catch (err) {
        await conn.rollback();
        console.error(`[CollabStore] storeState 失败 note=${noteId}:`, err.message);
        throw err;
      } finally {
        conn.release();
      }
    },
  };
}
