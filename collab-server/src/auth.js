import jwt from 'jsonwebtoken';
import { canAccessNote } from './db.js';

export function createAuthenticator({ pool, jwtConfig }) {
  return async function authenticate({ documentName, token }) {
    const noteId = Number(documentName);
    if (!Number.isInteger(noteId) || noteId <= 0) {
      throw new Error('Invalid document name');
    }
    if (!token) {
      throw new Error('Missing authentication token');
    }

    let claims;
    try {
      claims = jwt.verify(token, jwtConfig.secret, { algorithms: [jwtConfig.algorithm] });
    } catch {
      throw new Error('Invalid or expired token');
    }

    const userId = Number(claims.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new Error('Invalid token subject');
    }

    // 与 NoteService.assertCanRead 等价：作者或协作者，且笔记未软删除
    if (!(await canAccessNote(pool, noteId, userId))) {
      throw new Error('Not authorized for this note');
    }

    return { userId, noteId };
  };
}
