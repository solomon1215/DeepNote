import * as Y from 'yjs';
import { getSchema } from '@tiptap/core';
import { generateJSON } from '@tiptap/html';
import { prosemirrorJSONToYXmlFragment } from 'y-prosemirror';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Highlight from '@tiptap/extension-highlight';
import Typography from '@tiptap/extension-typography';
import Image from '@tiptap/extension-image';
import { Extension, InputRule } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Mathematics } from '@tiptap/extension-mathematics';
import { NoteLink } from './noteLinkExtension';

/**
 * 补充行内公式输入规则：输入 $...$ + 空格 转为 inlineMath 节点。
 * mathematics@3.30.2 官方只内置了 $$...$$ 块级规则，行内规则缺失。
 */
const InlineMathInputRule = Extension.create({
  name: 'inlineMathInputRule',
  addInputRules() {
    return [
      new InputRule({
        find: /(?<!\$)\$([^$\n]+?)\$(?!\$)\s$/,
        handler: ({ state, range, match }) => {
          const type = state.schema.nodes.inlineMath;
          const latex = match[1].trim();
          if (!type || !latex) return null;
          const { tr } = state;
          tr.replaceWith(range.from, range.to, type.create({ latex }));
        },
      }),
    ];
  },
});

/**
 * 数学公式编辑弹窗回调参数：节点位置、行内/块级、当前 LaTeX
 */
export interface MathClickPayload {
  pos: number;
  kind: 'inline' | 'block';
  latex: string;
}

type MathClickHandler = (payload: MathClickPayload) => void;

const createMathClick = (onMathClick?: MathClickHandler, kind: 'inline' | 'block' = 'inline') =>
  onMathClick
    ? (node: ProseMirrorNode, pos: number) =>
        onMathClick({ pos, kind, latex: String(node.attrs.latex ?? '') })
    : undefined;

/** 与 NoteEditorPage 共用的基础扩展，保证 HTML 快照与 Yjs 文档 schema 一致 */
export function createBaseExtensions(
  collaborative = false,
  onMathClick?: MathClickHandler,
) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false },
      ...(collaborative ? { undoRedo: false } : {}),
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight,
    Typography,
    Image.configure({ inline: false, allowBase64: false }),
    Mathematics.configure({
      inlineOptions: { onClick: createMathClick(onMathClick, 'inline') },
      blockOptions: { onClick: createMathClick(onMathClick, 'block') },
    }),
    InlineMathInputRule,
    NoteLink,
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

/**
 * 历史版本回滚：在单个 Yjs 事务内替换正文 Fragment 并更新标题，
 * 所有在线协作者通过 Yjs 实时收到本次恢复，Hocuspocus 落盘同步双表。
 */
export function restoreHtmlToYDoc(ydoc: Y.Doc, title: string, html: string, field = 'default') {
  ydoc.transact(() => {
    applyHtmlToYDoc(ydoc, html, field);
    if (title) {
      ydoc.getMap<string>('meta').set('title', title);
    }
  });
}

/**
 * 幂等存量懒迁移：在单个 Yjs 事务内原子地检查标记/正文并写入初始 HTML。
 * 一旦某个客户端完成迁移并同步给其他人，后续到达的客户端会看到 htmlMigrated 标记或已有正文而跳过。
 */
export function migrateLegacyHtmlOnce(ydoc: Y.Doc, html: string, field = 'default'): boolean {
  if (!html) return false;
  let applied = false;
  ydoc.transact(() => {
    const meta = ydoc.getMap('meta');
    if (meta.get('htmlMigrated')) return;
    const fragment = ydoc.getXmlFragment(field);
    meta.set('htmlMigrated', true);
    if (fragment.length > 0) return;
    const json = generateJSON(html, HTML_EXTENSIONS);
    prosemirrorJSONToYXmlFragment(htmlSchema, json, fragment);
    applied = true;
  });
  return applied;
}
