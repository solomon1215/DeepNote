import jwt from 'jsonwebtoken';
import { getNotePermission } from './db.js';

export function createAuthenticator({ pool, jwtConfig }) {
  return async function authenticate({ documentName, token, connectionConfig }) {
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

    // 与 NoteService.resolveRole 等价：作者（OWNER）或协作者角色（ADMIN/EDIT/VIEW），且笔记未软删除
    const permission = await getNotePermission(pool, noteId, userId);
    if (!permission) {
      throw new Error('Not authorized for this note');
    }

    // VIEW 角色以只读连接接入：Hocuspocus 服务端会直接拒绝其 Yjs update / syncStep2 写入，
    // 同时仍允许接收实时更新与发送 awareness（光标/在线状态）。
    const readOnly = permission === 'VIEW';
    if (connectionConfig) {
      connectionConfig.readOnly = readOnly;
    }

    return { userId, noteId, permission, readOnly };
  };
}
