/** 双向链接纯逻辑：`[[` 触发检测、候选插入（便于单测） */

export interface NoteLinkSuggestionRange {
  /** `[[query` 起始位置（ProseMirror 文档绝对坐标） */
  from: number;
  /** 光标位置 */
  to: number;
}

export interface NoteLinkSuggestionState {
  query: string;
  range: NoteLinkSuggestionRange;
}

/** 触发词：`[[` + 最多 30 个非 `[]` 字符，且必须贴着光标 */
const TRIGGER_RE = /\[\[([^\[\]]{0,30})$/;

/**
 * 检测光标前是否正在输入 `[[query`。
 * 返回 null 表示无建议；codeBlock 内不触发。
 */
export function detectNoteLinkSuggestion(
  state: {
    selection: { $from: { pos: number; parentOffset: number; parent: { type: { name: string }; textBetween: (from: number, to: number) => string } }; empty: boolean };
  },
  view?: { coordsAtPos?: (pos: number) => { left: number; top: number; bottom?: number } }
): NoteLinkSuggestionState | null {
  const { $from, empty } = state.selection as any;
  if (!empty) return null;
  if ($from.parent.type?.name === 'codeBlock') return null;
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
  const match = TRIGGER_RE.exec(textBefore);
  if (!match) return null;
  const result: NoteLinkSuggestionState = {
    query: match[1] ?? '',
    range: { from: $from.pos - match[0].length, to: $from.pos },
  };
  return result;
}

/** 插入笔记链接节点的 insertContent 内容：删除 `[[query` 文本后落 noteLink 并补一个空格 */
export function buildInsertNoteLinkContent(
  noteId: number,
  label: string
): ({ type: 'noteLink'; attrs: { noteId: number; label: string } } | { type: 'text'; text: string })[] {
  return [
    { type: 'noteLink', attrs: { noteId, label } },
    { type: 'text', text: ' ' },
  ];
}

/** 候选标题匹配（大小写不敏感多词子串） */
export function matchLinkCandidate(title: string, query: string): boolean {
  const kw = query.trim().toLowerCase();
  if (!kw) return true;
  const target = (title || '').toLowerCase();
  return kw.split(/\s+/).every((part) => target.includes(part));
}
