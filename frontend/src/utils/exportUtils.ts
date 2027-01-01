import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import katex from 'katex';
import type * as XLSXTypes from 'xlsx';

const turndownService = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
});
turndownService.use(gfm);

/** 富文本行内公式节点（<span data-type="inline-math" data-latex="...">）→ $...$ */
turndownService.addRule('inlineMath', {
  filter: (node) =>
    node.nodeName === 'SPAN' && (node as HTMLElement).getAttribute('data-type') === 'inline-math',
  replacement: (_content, node) => {
    const latex = (node as HTMLElement).getAttribute('data-latex')?.trim() ?? '';
    return latex ? `$${latex}$` : '';
  },
});

/** 富文本块级公式节点（<div data-type="block-math" data-latex="...">）→ $$...$$ */
turndownService.addRule('blockMath', {
  filter: (node) =>
    node.nodeName === 'DIV' && (node as HTMLElement).getAttribute('data-type') === 'block-math',
  replacement: (_content, node) => {
    const latex = (node as HTMLElement).getAttribute('data-latex')?.trim() ?? '';
    return latex ? `\n\n$$${latex}$$\n\n` : '';
  },
});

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

/** 导出时把站内相对图片/链接转成绝对地址，导出文件离线打开也能访问资源 */
function absolutizeHtmlUrls(html: string, forMarkdown = false): string {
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
  if (forMarkdown) {
    // Turndown 会把没有子文本的空节点判为 blank 直接丢弃，补占位文本让公式规则生效
    container.querySelectorAll('[data-type="inline-math"], [data-type="block-math"]').forEach((math) => {
      if (!math.textContent) math.textContent = math.getAttribute('data-latex') || '';
    });
  }
  return container.innerHTML;
}

export function exportAsMarkdown(title: string, html: string) {
  const markdown = turndownService.turndown(absolutizeHtmlUrls(html, true));
  const content = `# ${title}\n\n${markdown}`;
  downloadFile(content, `${sanitizeFilename(title)}.md`, 'text/markdown');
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

/** 从正在编辑的 Univer 实例回读公式计算值，导出时公式单元格直接显示数据而不是公式 */
export type ValueResolver = (row: number, col: number) => unknown;

function applyValueResolver(sheets: SheetData[], resolveValue?: ValueResolver): SheetData[] {
  if (!resolveValue) return sheets;
  return sheets.map((sheet) => {
    let changed = false;
    const cellData: Record<number, Record<number, WorkbookCell>> = {};
    Object.entries(sheet.cellData).forEach(([rStr, rowObj]) => {
      const r = Number(rStr);
      Object.entries(rowObj).forEach(([cStr, cell]) => {
        const c = Number(cStr);
        let next = cell;
        const missingValue = cell.v === null || cell.v === undefined || cell.v === '';
        if (missingValue && typeof cell.f === 'string' && cell.f.trim()) {
          try {
            const resolved = resolveValue(r, c);
            if (resolved !== null && resolved !== undefined && typeof resolved !== 'object') {
              next = { ...cell, v: resolved };
              changed = true;
            }
          } catch {
            // 回读失败时保持原单元格
          }
        }
        if (!cellData[r]) cellData[r] = {};
        cellData[r][c] = next;
      });
    });
    return changed ? { ...sheet, cellData } : sheet;
  });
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

function sanitizeSheetName(name: string, fallback: string): string {
  const clean = name.replace(/[\\/?*[\]:]/g, '_').substring(0, 31).trim();
  return clean || fallback;
}

export async function exportSpreadsheetAsXlsx(title: string, snapshot: string, resolveValue?: ValueResolver) {
  const XLSX = await import('xlsx');
  const sheets = applyValueResolver(parseWorkbookSnapshot(snapshot), resolveValue);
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
        const hasValue = cell.v !== null && cell.v !== undefined && cell.v !== '';
        if (hasValue) {
          out.v = cell.v;
          if (typeof cell.v === 'number') out.t = 'n';
          else if (typeof cell.v === 'boolean') out.t = 'b';
          else out.t = 's';
        } else if (formula) {
          // 没有缓存计算值的公式以 0 占位并设置 fullCalcOnLoad，由 Excel/WPS 打开时重算出真实结果
          out.v = 0;
          out.t = 'n';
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

  (workbook as unknown as { Workbook?: unknown }).Workbook = { CalcPr: { fullCalcOnLoad: true } };
  const data = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  downloadBlob(
    new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${sanitizeFilename(title)}.xlsx`,
  );
}

function sheetsToHtml(sheets: SheetData[], showSheetTitles: boolean): string {
  if (!sheets.length) return '<p class="pdf-empty">（空表格）</p>';
  return sheets
    .map((sheet) => {
      const heading = showSheetTitles ? `<h2>${escapeHtml(sheet.name)}</h2>` : '';
      const rows = sheetToMatrix(sheet);
      if (!rows.length || !rows[0].length) {
        return `${heading}<p class="pdf-empty">（空表格）</p>`;
      }
      const head = `<thead><tr>${rows[0].map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead>`;
      const body = rows
        .slice(1)
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('');
      return `${heading}<table>${head}<tbody>${body}</tbody></table>`;
    })
    .join('\n');
}

const PDF_BASE_CSS = `
  .deepnote-pdf-root {
    box-sizing: border-box;
    background: #ffffff;
    color: #2d3748;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif;
    font-size: 14px;
    line-height: 1.75;
    word-break: break-word;
    overflow-wrap: anywhere;
  }
  .deepnote-pdf-root * { box-sizing: border-box; }
  .deepnote-pdf-root h1.pdf-title {
    margin: 0 0 20px;
    padding-bottom: 8px;
    font-size: 24px;
    color: #1e3a5f;
    border-bottom: 2px solid #e2e8f0;
    line-height: 1.35;
  }
  .deepnote-pdf-root h1, .deepnote-pdf-root h2, .deepnote-pdf-root h3,
  .deepnote-pdf-root h4, .deepnote-pdf-root h5, .deepnote-pdf-root h6 {
    margin: 18px 0 10px;
    line-height: 1.4;
    color: #1a202c;
  }
  .deepnote-pdf-root h1 { font-size: 20px; }
  .deepnote-pdf-root h2 { font-size: 18px; }
  .deepnote-pdf-root h3 { font-size: 16px; }
  .deepnote-pdf-root p { margin: 10px 0; }
  .deepnote-pdf-root ul, .deepnote-pdf-root ol { margin: 10px 0; padding-left: 24px; }
  .deepnote-pdf-root li { margin: 4px 0; }
  .deepnote-pdf-root img { max-width: 100%; height: auto; display: block; margin: 10px 0; }
  .deepnote-pdf-root a { color: #1e3a5f; text-decoration: underline; }
  .deepnote-pdf-root blockquote {
    margin: 12px 0;
    padding: 6px 14px;
    border-left: 4px solid #1e3a5f;
    color: #718096;
    background: #f7fafc;
  }
  .deepnote-pdf-root pre {
    margin: 12px 0;
    padding: 12px 14px;
    background: #f7fafc;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    white-space: pre-wrap;
    font-family: Consolas, 'SFMono-Regular', Menlo, monospace;
    font-size: 12px;
    line-height: 1.6;
  }
  .deepnote-pdf-root code {
    padding: 1px 5px;
    background: #f7fafc;
    border-radius: 4px;
    font-family: Consolas, 'SFMono-Regular', Menlo, monospace;
    font-size: 12.5px;
  }
  .deepnote-pdf-root pre code { padding: 0; background: transparent; }
  .deepnote-pdf-root table { border-collapse: collapse; width: 100%; margin: 12px 0; table-layout: fixed; }
  .deepnote-pdf-root th, .deepnote-pdf-root td {
    border: 1px solid #cbd5e0;
    padding: 6px 10px;
    text-align: left;
    vertical-align: top;
    font-size: 13px;
  }
  .deepnote-pdf-root th { background: #f7fafc; font-weight: 600; }
  .deepnote-pdf-root hr { border: none; border-top: 1px solid #e2e8f0; margin: 16px 0; }
  .deepnote-pdf-root .pdf-empty { color: #a0aec0; }
  .deepnote-pdf-root .pdf-math-block { margin: 10px 0; text-align: center; overflow: visible; }
  .deepnote-pdf-root .katex { font-size: 1.06em; }
`;

const PDF_PAGE = {
  portrait: { widthMm: 210, heightMm: 297, layoutWidthPx: 794 },
  landscape: { widthMm: 297, heightMm: 210, layoutWidthPx: 1123 },
} as const;

const PDF_MARGIN_MM = 12;

function waitForImage(img: HTMLImageElement): Promise<void> {
  if (img.complete) return Promise.resolve();
  return new Promise((resolve) => {
    let timer: number | undefined;
    const finish = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      img.removeEventListener('load', finish);
      img.removeEventListener('error', finish);
      resolve();
    };
    timer = window.setTimeout(finish, 8000);
    img.addEventListener('load', finish);
    img.addEventListener('error', finish);
  });
}

/** 公式节点只带 data-latex 属性，PDF 截图前需转为 KaTeX 排版 DOM */
function renderMathNodesForPdf(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('[data-type="inline-math"], [data-type="block-math"]').forEach((node) => {
    const latex = node.getAttribute('data-latex')?.trim() ?? '';
    if (!latex) return;
    const displayMode = node.getAttribute('data-type') === 'block-math';
    try {
      node.innerHTML = katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false,
        output: 'html',
      });
    } catch {
      // 极端异常 LaTeX 回退为原文，避免整个 PDF 导出失败
      node.textContent = latex;
    }
    if (displayMode) node.classList.add('pdf-math-block');
  });
}

/**
 * 把一段 HTML 用浏览器渲染成图片后分页写入 A4 PDF。
 * 使用 html2canvas + jsPDF：直接复用系统字体渲染中文，避免 PDF 内嵌中文字体体积过大。
 */
async function renderHtmlToPdf(
  title: string,
  contentHtml: string,
  orientation: 'portrait' | 'landscape',
): Promise<void> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
    // NoteEditorPage 已全局引入 katex.min.css，这里兜底保证独立调用导出时也有 KaTeX 字体样式
    import('katex/dist/katex.min.css').catch(() => undefined),
  ]);
  const page = PDF_PAGE[orientation];
  const contentWidthMm = page.widthMm - PDF_MARGIN_MM * 2;
  const contentHeightMm = page.heightMm - PDF_MARGIN_MM * 2;

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${page.layoutWidthPx}px;background:#ffffff;pointer-events:none;z-index:-1;`;
  const style = document.createElement('style');
  style.textContent = PDF_BASE_CSS;
  const root = document.createElement('div');
  root.className = 'deepnote-pdf-root';
  root.innerHTML = contentHtml;
  renderMathNodesForPdf(root);
  host.appendChild(style);
  host.appendChild(root);
  document.body.appendChild(host);

  try {
    const images = Array.from(root.querySelectorAll('img'));
    await Promise.all(images.map((img) => waitForImage(img)));
    const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
    if (fonts?.ready) {
      await fonts.ready;
    }

    const canvas = await html2canvas(root, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
    });
    if (!canvas.width || !canvas.height) {
      throw new Error('empty canvas');
    }

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation, compress: true });
    const pxPerMm = canvas.width / contentWidthMm;
    const pageHeightPx = Math.max(1, Math.floor(contentHeightMm * pxPerMm));
    const totalPages = Math.max(1, Math.ceil(canvas.height / pageHeightPx));

    for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
      const sliceTop = pageIndex * pageHeightPx;
      const sliceHeight = Math.min(pageHeightPx, canvas.height - sliceTop);
      if (sliceHeight <= 0) break;
      if (pageIndex > 0) pdf.addPage();

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = sliceHeight;
      const ctx = pageCanvas.getContext('2d');
      if (!ctx) throw new Error('canvas context unavailable');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(canvas, 0, sliceTop, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);

      pdf.addImage(
        pageCanvas.toDataURL('image/jpeg', 0.92),
        'JPEG',
        PDF_MARGIN_MM,
        PDF_MARGIN_MM,
        contentWidthMm,
        sliceHeight / pxPerMm,
      );
    }
    pdf.save(`${sanitizeFilename(title)}.pdf`);
  } finally {
    document.body.removeChild(host);
  }
}

/** 富文本笔记导出 PDF（A4 纵向） */
export async function exportAsPdf(title: string, html: string) {
  const safeTitle = escapeHtml(title || 'untitled');
  const contentHtml = `<h1 class="pdf-title">${safeTitle}</h1>${absolutizeHtmlUrls(html || '')}`;
  await renderHtmlToPdf(title || 'untitled', contentHtml, 'portrait');
}

/** 表格笔记导出 PDF（A4 横向，按工作表输出表格） */
export async function exportSpreadsheetAsPdf(title: string, snapshot: string, resolveValue?: ValueResolver) {
  const sheets = applyValueResolver(parseWorkbookSnapshot(snapshot), resolveValue);
  const safeTitle = escapeHtml(title || 'untitled');
  const contentHtml = `<h1 class="pdf-title">${safeTitle}</h1>${sheetsToHtml(sheets, sheets.length > 1)}`;
  await renderHtmlToPdf(title || 'untitled', contentHtml, 'landscape');
}
