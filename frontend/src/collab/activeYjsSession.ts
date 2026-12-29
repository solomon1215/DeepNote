import type * as Y from 'yjs';

interface ActiveSession {
  noteId: number;
  ydoc: Y.Doc;
}

let active: ActiveSession | null = null;

export function setActiveYjsSession(noteId: number, ydoc: Y.Doc) {
  active = { noteId, ydoc };
}

export function clearActiveYjsSession(noteId: number) {
  if (active?.noteId === noteId) active = null;
}

/** 供 AI 抽屉等全局组件访问当前打开的 Yjs 文档，以便通过 CRDT 事务应用修改 */
export function getActiveYjsSession(noteId: number): Y.Doc | null {
  return active?.noteId === noteId ? active.ydoc : null;
}
