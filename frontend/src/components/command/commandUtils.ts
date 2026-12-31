/** 命令面板纯函数工具（便于单测） */

/** 去除搜索摘要里的 HTML 标签（ngram 搜索会返回 <mark> 高亮片段） */
export function stripHtml(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 命令标题匹配：大小写不敏感的子串匹配，支持多词（空格分隔）全部命中 */
export function matchCommand(label: string, keyword: string): boolean {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return true;
  const target = label.toLowerCase();
  return kw.split(/\s+/).every((part) => target.includes(part));
}
