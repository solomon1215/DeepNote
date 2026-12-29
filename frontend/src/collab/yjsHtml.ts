import * as Y from 'yjs';
import { getSchema } from '@tiptap/core';
import { generateJSON } from '@tiptap/html';
import { prosemirrorJSONToYXmlFragment } from 'y-prosemirror';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import Typography from '@tiptap/extension-typography';

/** 与 NoteEditorPage 共用的基础扩展，保证 HTML 快照与 Yjs 文档 schema 一致 */
export function createBaseExtensions(collaborative = false) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      ...(collaborative ? { undoRedo: false } : {}),
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Link.configure({ openOnClick: false }),
    Highlight,
    Typography,
  ];
}

const HTML_EXTENSIONS = createBaseExtensions();
const htmlSchema = getSchema(HTML_EXTENSIONS);

/**
 * 将 HTML 快照一次性转换为 Yjs 事务，替换 default XML Fragment。
 * 用于：存量笔记懒迁移、导入 Markdown/HTML、AI 应用修改建议。
 * 所有外部 HTML 写入必须走此函数，保证协作者通过 Yjs 同步收到变化。
 */
export function applyHtmlToYDoc(ydoc: Y.Doc, html: string, field = 'default') {
  const json = generateJSON(html || '<p></p>', HTML_EXTENSIONS);
  ydoc.transact(() => {
    const fragment = ydoc.getXmlFragment(field);
    fragment.delete(0, fragment.length);
    prosemirrorJSONToYXmlFragment(htmlSchema, json, fragment);
  });
}

/** 判断 Yjs 文档是否为空（用于触发存量笔记的 HTML 懒迁移） */
export function isYDocEmpty(ydoc: Y.Doc, field = 'default'): boolean {
  return ydoc.getXmlFragment(field).length === 0;
}
