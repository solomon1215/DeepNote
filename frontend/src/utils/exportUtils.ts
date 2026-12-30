import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import type * as XLSXTypes from 'xlsx';

const turndownService = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
});
turndownService.use(gfm);

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadFile(content: string, filename: string, mimeType: string) {
  downloadBlob(new Blob([content], { type: mimeType }), filename);
}

function sanitizeFilename(title: string): string {
  return title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').substring(0, 100) || 'untitled';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveUrl(url: string): string {
  if (!url) return url;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return url;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

/** 富文本导出时把站内相对图片/链接转成绝对地址，离线打开导出文件也能访问资源 */
function absolutizeHtmlUrls(html: string): string {
  if (typeof document === 'undefined' || !html) return html;
  const container = document.createElement('div');
  container.innerHTML = html;
  container.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src');
    if (src) img.setAttribute('src', resolveUrl(src));
  });
  container.querySelectorAll('a[href]').forEach((anchor) => {
    const href = anchor.getAttribute('href');
    if (href) anchor.setAttribute('href', resolveUrl(href));
  });
  return container.innerHTML;
}

function richHtmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof document === 'undefined') return html.replace(/<[^>]+>/g, '');
  const container = document.createElement('div');
  container.innerHTML = html;

  const renderChildren = (node: Node): string =>
    Array.from(node.childNodes).map(renderNode).join('');

  const renderNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style') return '';
    if (tag === 'br') return '\n';
    if (tag === 'img') return el.getAttribute('alt') || '';
    if (tag === 'tr') {
      const cells = Array.from(el.children).map((cell) =>
        renderNode(cell).replace(/\s+/g, ' ').trim(),
      );
      return `${cells.join('\t')}\n`;
    }
    if (tag === 'td' || tag === 'th') return renderChildren(el);
    if (tag === 'li') {
      const parent = el.parentElement;
      const ordered = parent?.tagName.toLowerCase() === 'ol';
      const index = ordered && parent ? Array.from(parent.children).indexOf(el) + 1 : 0;
      const prefix = ordered ? `${index}. ` : '- ';
      return `${prefix}${renderChildren(el).trim()}\n`;
    }
    if (['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'section', 'article'].includes(tag)) {
      return `${renderChildren(el)}\n`;
    }
    return renderChildren(el);
  };

  return renderChildren(container)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function exportAsMarkdown(title: string, html: string) {
  const markdown = turndownService.turndown(absolutizeHtmlUrls(html));
  const content = `# ${title}\n\n${markdown}`;
  downloadFile(content, `${sanitizeFilename(title)}.md`, 'text/markdown');
}

export function exportAsHtml(title: string, html: string) {
  const safeTitle = escapeHtml(title);
  const fullHtml = `<!DOCTYPE html>
<html lang="zh">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 800px; margin: 0 auto; padding: 40px 20px; line-height: 1.6; color: #2d3748; }
    h1 { color: #1e3a5f; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; }
    h2 { color: #2d3748; margin-top: 24px; }
    code { background: #f7fafc; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    pre { background: #f7fafc; padding: 16px; border-radius: 8px; overflow-x: auto; }
    blockquote { border-left: 4px solid #1e3a5f; margin: 0; padding-left: 16px; color: #718096; }
    a { color: #1e3a5f; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: left; }
    th { background: #f7fafc; }
  </style>
</head>
<body>
  <h1>${safeTitle}</h1>
  ${absolutizeHtmlUrls(html)}
</body>
</html>`;
  downloadFile(fullHtml, `${sanitizeFilename(title)}.html`, 'text/html');
}

export function exportAsPlainText(title: string, html: string) {
  const content = `${title}\n\n${richHtmlToPlainText(html)}`;
  downloadFile(content, `${sanitizeFilename(title)}.txt`, 'text/plain');
}

interface WorkbookCell {
  v?: unknown;
  f?: string | null;
}

interface SheetData {
  name: string;
  rowCount: number;
  colCount: number;
  cellData: Record<number, Record<number, WorkbookCell>>;
}

function parseWorkbookSnapshot(snapshot: string | null | undefined): SheetData[] {
  if (!snapshot) return [];
  let raw = snapshot.trim();
  if (!raw || raw.startsWith('<')) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const workbook = parsed as { sheetOrder?: unknown; sheets?: Record<string, unknown> } | null;
  if (!workbook || typeof workbook !== 'object' || !workbook.sheets || typeof workbook.sheets !== 'object') {
    return [];
  }
  const order = Array.isArray(workbook.sheetOrder)
    ? workbook.sheetOrder.filter((id): id is string => typeof id === 'string' && id in (workbook.sheets as object))
    : [];
  const ids = [...new Set([...order, ...Object.keys(workbook.sheets)])];
  const sheets: SheetData[] = [];
  for (const id of ids) {
    const sheet = workbook.sheets[id] as {
      name?: unknown;
      rowCount?: unknown;
      columnCount?: unknown;
      cellData?: unknown;
    } | undefined;
    if (!sheet || typeof sheet !== 'object') continue;
    const cellData: Record<number, Record<number, WorkbookCell>> = {};
    let maxRow = 0;
    let maxCol = 0;
    const rawCells = sheet.cellData;
    if (rawCells && typeof rawCells === 'object') {
      for (const [rowKey, rowValue] of Object.entries(rawCells as Record<string, unknown>)) {
        const r = Number(rowKey);
        if (!Number.isInteger(r) || r < 0 || !rowValue || typeof rowValue !== 'object') continue;
        for (const [colKey, rawCell] of Object.entries(rowValue as Record<string, unknown>)) {
          const c = Number(colKey);
          if (!Number.isInteger(c) || c < 0 || !rawCell || typeof rawCell !== 'object') continue;
          const cell = rawCell as WorkbookCell;
          const hasValue = cell.v !== null && cell.v !== undefined && cell.v !== '';
          const hasFormula = typeof cell.f === 'string' && cell.f.trim() !== '';
          if (!hasValue && !hasFormula) continue;
          if (!cellData[r]) cellData[r] = {};
          cellData[r][c] = cell;
          maxRow = Math.max(maxRow, r + 1);
          maxCol = Math.max(maxCol, c + 1);
        }
      }
    }
    sheets.push({
      name: typeof sheet.name === 'string' && sheet.name.trim() ? sheet.name : `Sheet${sheets.length + 1}`,
      rowCount: maxRow,
      colCount: maxCol,
      cellData,
    });
  }
  return sheets;
}

function cellDisplayValue(cell: WorkbookCell | undefined): string {
  if (!cell) return '';
  if (cell.v !== null && cell.v !== undefined) return String(cell.v);
  if (typeof cell.f === 'string') return cell.f;
  return '';
}

function sheetToMatrix(sheet: SheetData): string[][] {
  const rows: string[][] = [];
  for (let r = 0; r < sheet.rowCount; r += 1) {
    const row: string[] = [];
    for (let c = 0; c < sheet.colCount; c += 1) {
      row.push(cellDisplayValue(sheet.cellData[r]?.[c]));
    }
    rows.push(row);
  }
  return rows;
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function sheetToMarkdown(sheet: SheetData): string {
  const rows = sheetToMatrix(sheet);
  if (!rows.length || !rows[0].length) return '';
  const header = rows[0].map(escapeMarkdownCell);
  const separator = rows[0].map(() => '---');
  const body = rows.slice(1).map((row) => row.map(escapeMarkdownCell));
  return [header, separator, ...body].map((row) => `| ${row.join(' | ')} |`).join('\n');
}

function sheetToText(sheet: SheetData): string {
  return sheetToMatrix(sheet)
    .map((row) => row.join('\t'))
    .join('\n');
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function sheetsToHtml(sheets: SheetData[]): string {
  if (!sheets.length) return '<p></p>';
  return sheets
    .map((sheet) => {
      const rows = sheetToMatrix(sheet);
      if (!rows.length || !rows[0].length) {
        return `<h2>${escapeHtml(sheet.name)}</h2>\n<p>（空表格）</p>`;
      }
      const head = `<thead><tr>${rows[0].map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead>`;
      const body = rows
        .slice(1)
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('');
      return `<h2>${escapeHtml(sheet.name)}</h2>\n<table>${head}<tbody>${body}</tbody></table>`;
    })
    .join('\n');
}

export function exportSpreadsheetAsMarkdown(title: string, snapshot: string) {
  const sheets = parseWorkbookSnapshot(snapshot);
  const parts = sheets
    .map((sheet) => {
      const table = sheetToMarkdown(sheet);
      return sheets.length > 1
        ? `## ${sheet.name}\n\n${table || '（空表格）'}`
        : table || '（空表格）';
    })
    .filter(Boolean);
  const content = `# ${title}\n\n${parts.length ? parts.join('\n\n') : '（空表格）'}`;
  downloadFile(content, `${sanitizeFilename(title)}.md`, 'text/markdown');
}

export function exportSpreadsheetAsHtml(title: string, snapshot: string) {
  const safeTitle = escapeHtml(title);
  const sheets = parseWorkbookSnapshot(snapshot);
  const body = sheetsToHtml(sheets);
  const fullHtml = `<!DOCTYPE html>
<html lang="zh">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 960px; margin: 0 auto; padding: 40px 20px; line-height: 1.6; color: #2d3748; }
    h1 { color: #1e3a5f; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; }
    h2 { color: #2d3748; margin-top: 24px; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: left; }
    th { background: #f7fafc; }
  </style>
</head>
<body>
  <h1>${safeTitle}</h1>
  ${body}
</body>
</html>`;
  downloadFile(fullHtml, `${sanitizeFilename(title)}.html`, 'text/html');
}

export function exportSpreadsheetAsPlainText(title: string, snapshot: string) {
  const sheets = parseWorkbookSnapshot(snapshot);
  const parts = sheets
    .filter((sheet) => sheet.rowCount > 0 && sheet.colCount > 0)
    .map((sheet) => (sheets.length > 1 ? `${sheet.name}\n${sheetToText(sheet)}` : sheetToText(sheet)));
  const content = `${title}\n\n${parts.length ? parts.join('\n\n') : ''}`;
  downloadFile(content, `${sanitizeFilename(title)}.txt`, 'text/plain');
}

export function exportSpreadsheetAsCsv(title: string, snapshot: string) {
  const sheets = parseWorkbookSnapshot(snapshot);
  const first = sheets[0];
  const content = first
    ? sheetToMatrix(first).map((row) => row.map((cell) => csvEscape(cell)).join(',')).join('\r\n')
    : '';
  downloadFile(`\uFEFF${content}`, `${sanitizeFilename(title)}.csv`, 'text/csv;charset=utf-8');
}

function sanitizeSheetName(name: string, fallback: string): string {
  const clean = name.replace(/[\\/?*[\]:]/g, '_').substring(0, 31).trim();
  return clean || fallback;
}

export async function exportSpreadsheetAsXlsx(title: string, snapshot: string) {
  const XLSX = await import('xlsx');
  const sheets = parseWorkbookSnapshot(snapshot);
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const targets = sheets.length ? sheets : [{
    name: 'Sheet1',
    rowCount: 0,
    colCount: 0,
    cellData: {},
  }];

  targets.forEach((sheet, index) => {
    let sheetName = sanitizeSheetName(sheet.name, `Sheet${index + 1}`);
    while (usedNames.has(sheetName)) sheetName = `${sheetName.slice(0, 28)}_${index + 1}`;
    usedNames.add(sheetName);

    const worksheet: Record<string, unknown> = {};
    let maxRow = 0;
    let maxCol = 0;
    for (let r = 0; r < sheet.rowCount; r += 1) {
      for (let c = 0; c < sheet.colCount; c += 1) {
        const cell = sheet.cellData[r]?.[c];
        if (!cell) continue;
        const out: Record<string, unknown> = {};
        const formula = typeof cell.f === 'string' ? cell.f.trim() : '';
        if (formula) out.f = formula.startsWith('=') ? formula.slice(1) : formula;
        if (cell.v !== null && cell.v !== undefined && cell.v !== '') {
          out.v = cell.v;
          if (typeof cell.v === 'number') out.t = 'n';
          else if (typeof cell.v === 'boolean') out.t = 'b';
          else out.t = 's';
        } else if (formula) {
          out.v = formula;
          out.t = 's';
        }
        if (Object.keys(out).length) {
          worksheet[XLSX.utils.encode_cell({ r, c })] = out;
          maxRow = Math.max(maxRow, r + 1);
          maxCol = Math.max(maxCol, c + 1);
        }
      }
    }
    if (maxRow > 0 && maxCol > 0) {
      worksheet['!ref'] = XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: maxRow - 1, c: maxCol - 1 },
      });
    }
    XLSX.utils.book_append_sheet(workbook, worksheet as unknown as XLSXTypes.WorkSheet, sheetName);
  });

  const data = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  downloadBlob(
    new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${sanitizeFilename(title)}.xlsx`,
  );
}
