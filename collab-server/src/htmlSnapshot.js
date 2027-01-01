import * as Y from 'yjs';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 将 Y.XmlText 的 delta（带 marks 属性）序列化为 HTML 片段。
 */
function serializeXmlText(textNode) {
  let html = '';
  for (const op of textNode.toDelta()) {
    if (typeof op.insert !== 'string' || op.insert.length === 0) continue;
    let piece = escapeHtml(op.insert);
    const attrs = op.attributes || {};
    if (attrs.code) piece = `<code>${piece}</code>`;
    if (attrs.strike) piece = `<s>${piece}</s>`;
    if (attrs.underline) piece = `<u>${piece}</u>`;
    if (attrs.italic) piece = `<em>${piece}</em>`;
    if (attrs.bold) piece = `<strong>${piece}</strong>`;
    if (attrs.highlight) piece = `<mark>${piece}</mark>`;
    if (attrs.link && typeof attrs.link === 'object' && attrs.link.href) {
      piece = `<a href="${escapeHtml(attrs.link.href)}" target="_blank" rel="noopener noreferrer">${piece}</a>`;
    }
    html += piece;
  }
  return html;
}

const SIMPLE_TAGS = {
  paragraph: 'p',
  blockquote: 'blockquote',
  bulletlist: 'ul',
  orderedlist: 'ol',
  listitem: 'li',
  table: 'table',
  tablerow: 'tr',
  tablecell: 'td',
  tableheader: 'th',
  tasklist: 'ul',
  taskitem: 'li',
  textstyle: 'span',
  highlight: 'mark',
  underline: 'u',
  superscript: 'sup',
  subscript: 'sub',
  bold: 'strong',
  italic: 'em',
  strike: 's',
  code: 'code',
};

function renderChildren(node) {
  return node
    .toArray()
    .map(child => (child instanceof Y.XmlText ? serializeXmlText(child) : serializeXmlNode(child)))
    .join('');
}

function serializeXmlNode(node) {
  if (!(node instanceof Y.XmlElement)) return '';
  const name = node.nodeName;
  const attrs = node.getAttributes() || {};

  switch (name) {
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(attrs.level) || 1));
      return `<h${level}>${renderChildren(node)}</h${level}>`;
    }
    case 'horizontalrule':
      return '<hr />';
    case 'hardbreak':
      return '<br />';
    case 'codeblock':
      return `<pre><code>${renderChildren(node)}</code></pre>`;
    case 'link': {
      const href = attrs.href ? ` href="${escapeHtml(attrs.href)}"` : '';
      return `<a${href} target="_blank" rel="noopener noreferrer">${renderChildren(node)}</a>`;
    }
    case 'image': {
      const src = attrs.src ? ` src="${escapeHtml(attrs.src)}"` : '';
      const alt = attrs.alt ? ` alt="${escapeHtml(attrs.alt)}"` : '';
      return `<img${src}${alt} />`;
    }
    case 'notelink': {
      // 双向链接节点：保留 data-note-id 供后端提取链接关系
      const noteId = attrs.noteId != null ? ` data-note-id="${escapeHtml(String(attrs.noteId))}"` : '';
      const label = String(attrs.label ?? '');
      return `<span${noteId} data-note-label="${escapeHtml(label)}" class="note-link">${escapeHtml(label)}</span>`;
    }
    case 'inlineMath':
    case 'blockMath': {
      // 数学公式节点：保留 data-latex 供前端 KaTeX 渲染与回填解析
      const latex = String(attrs.latex ?? '');
      const isBlock = name === 'blockMath';
      const tag = isBlock ? 'div' : 'span';
      return `<${tag} data-type="${isBlock ? 'block-math' : 'inline-math'}" data-latex="${escapeHtml(latex)}"></${tag}>`;
    }
    case 'orderedlist': {
      const start = attrs.start ? ` start="${escapeHtml(attrs.start)}"` : '';
      return `<ol${start}>${renderChildren(node)}</ol>`;
    }
    case 'tasklist':
      return `<ul data-type="taskList">${renderChildren(node)}</ul>`;
    case 'taskitem': {
      const checked = attrs.checked === true || attrs.checked === 'true' ? '1' : '0';
      return `<li data-type="taskItem" data-checked="${checked}">${renderChildren(node)}</li>`;
    }
    default: {
      const tag = SIMPLE_TAGS[name];
      if (tag) return `<${tag}>${renderChildren(node)}</${tag}>`;
      // 未知节点类型兜底为 div，避免内容丢失
      return `<div>${renderChildren(node)}</div>`;
    }
  }
}

/** 将 Y.Doc 的 ProseMirror XML Fragment 序列化为 HTML 快照 */
export function serializeDocToHtml(document, field = 'default') {
  const fragment = document.getXmlFragment(field);
  return fragment
    .toArray()
    .map(child => (child instanceof Y.XmlText ? serializeXmlText(child) : serializeXmlNode(child)))
    .join('');
}
