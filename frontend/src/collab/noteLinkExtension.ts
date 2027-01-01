import { Node, mergeAttributes } from '@tiptap/core';

/**
 * 笔记内联链接节点：指向另一篇笔记的「双链」原子节点。
 * 序列化为 <span data-note-id="N" data-note-label="标题" class="note-link">标题</span>，
 * 后端据此（data-note-id）提取链接关系构建 note_links 索引。
 */
export const NoteLink = Node.create({
  name: 'noteLink',
  inline: true,
  group: 'inline',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      noteId: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute('data-note-id');
          const id = raw ? Number(raw) : NaN;
          return Number.isFinite(id) ? id : null;
        },
        renderHTML: (attributes) => ({ 'data-note-id': attributes.noteId ?? undefined }),
      },
      label: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-note-label') || element.textContent || '',
        renderHTML: (attributes) => ({ 'data-note-label': attributes.label ?? undefined }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-note-id]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ 'data-type': 'noteLink', class: 'note-link' }, HTMLAttributes),
      String(node.attrs.label ?? ''),
    ];
  },

  renderText({ node }) {
    return `[[${node.attrs.label ?? ''}]]`;
  },
});
