/** 与后端 PlainTextExtractor 对齐：从 HTML 或工作簿 JSON 提取干净纯文本 */

const SCRIPT_STYLE_RE = /<(script|style)[^>]*>[\s\S]*?<\/\1>/gi;
const BLOCK_TAGS_RE = /<\/?(?:p|div|br|li|ul|ol|h[1-6]|tr|td|th|pre|blockquote|section|article|hr)[^>]*>/gi;
const INLINE_TAGS_RE = /<\/?[a-zA-Z][^>]*>/g;

export function htmlToPlainText(html) {
  if (!html) return '';
  let s = html
    .replace(SCRIPT_STYLE_RE, ' ')
    .replace(BLOCK_TAGS_RE, ' ')
    .replace(INLINE_TAGS_RE, '');
  s = s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => {
      const code = Number(d);
      return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
  return s.replace(/\s+/g, ' ').trim();
}

export function sheetJsonToPlainText(json) {
  if (!json) return '';
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    const sheets = data?.sheets;
    if (!sheets || typeof sheets !== 'object') return '';
    const tokens = [];
    for (const sheet of Object.values(sheets)) {
      if (sheet?.name && String(sheet.name).trim()) tokens.push(String(sheet.name));
      const cellData = sheet?.cellData;
      if (!cellData || typeof cellData !== 'object') continue;
      for (const row of Object.values(cellData)) {
        if (!row || typeof row !== 'object') continue;
        for (const cell of Object.values(row)) {
          if (!cell || typeof cell !== 'object') continue;
          const v = cell.v;
          if (v !== null && v !== undefined && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') && String(v).trim() !== '') {
            tokens.push(String(v));
          }
          if (typeof cell.f === 'string' && cell.f.trim() !== '') tokens.push(cell.f);
        }
      }
    }
    return tokens.join(' ').replace(/\s+/g, ' ').trim().slice(0, 1000000);
  } catch {
    return '';
  }
}
