import { marked } from 'marked';
import type * as XLSXTypes from 'xlsx';

export interface ImportResult {
  title: string;
  content: string;
}

export interface SpreadsheetImportResult {
  title: string;
  sheetName: string;
  snapshot: string;
}

const MAX_IMPORT_ROWS = 10000;
const MAX_IMPORT_COLS = 200;
const DEFAULT_ROW_COUNT = 1000;
const DEFAULT_COL_COUNT = 26;

export async function importFromMarkdown(file: File): Promise<ImportResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const html = marked.parse(text) as string;
        const lines = text.split('\n').filter(l => l.trim());
        const title = lines.length > 0 ? lines[0].replace(/^#+\s*/, '').trim() : 'Untitled';
        resolve({ title, content: html });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsArrayBuffer(file);
  });
}

function formatDateCell(date: Date): string {
  const y = date.getFullYear();
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 解析 Excel 文件（取首个工作表）为 DeepNote 工作簿快照。
 * 保留单元格值、公式与日期显示文本；超过行列上限的内容会被截断。
 */
export async function importFromExcel(file: File): Promise<SpreadsheetImportResult> {
  if (!/\.(xlsx|xls)$/i.test(file.name)) {
    throw new Error('不是有效的 Excel 文件');
  }

  const XLSX = await import('xlsx');
  let workbook: XLSXTypes.WorkBook;
  try {
    const buffer = await readFileAsArrayBuffer(file);
    const bytes = new Uint8Array(buffer);
    // .xlsx 为 ZIP 容器，旧版 .xls 为 OLE 复合文档；拦住纯文本等伪装文件
    const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOle = bytes.length >= 8
      && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
    if (!isZip && !isOle) throw new Error('不是有效的 Excel 文件');
    workbook = XLSX.read(buffer, { type: 'array', cellFormula: true, cellNF: true });
  } catch {
    throw new Error('无法解析 Excel 文件');
  }

  const sheetName = workbook.SheetNames?.[0];
  if (!sheetName) {
    throw new Error('Excel 文件中没有工作表');
  }
  const worksheet = workbook.Sheets[sheetName];
  const cellData: Record<number, Record<number, { v?: unknown; f?: string }>> = {};
  let maxRow = -1;
  let maxCol = -1;

  const ref = worksheet?.['!ref'];
  if (worksheet && typeof ref === 'string' && ref) {
    const range = XLSX.utils.decode_range(ref);
    const lastRow = Math.min(range.e.r, MAX_IMPORT_ROWS - 1);
    const lastCol = Math.min(range.e.c, MAX_IMPORT_COLS - 1);
    for (let r = range.s.r; r <= lastRow; r += 1) {
      for (let c = range.s.c; c <= lastCol; c += 1) {
        const cell = worksheet[XLSX.utils.encode_cell({ r, c })] as XLSXTypes.CellObject | undefined;
        if (!cell || cell.t === 'z') continue;

        const out: { v?: unknown; f?: string } = {};
        if (typeof cell.f === 'string' && cell.f.trim()) {
          const formula = cell.f.trim();
          out.f = formula.startsWith('=') ? formula : `=${formula}`;
        }

        let value: unknown = cell.v;
        if (cell.t === 'd' && cell.v instanceof Date) {
          value = formatDateCell(cell.v);
        } else if (cell.t === 'n') {
          if (
            typeof cell.v === 'number'
            && typeof cell.z === 'string'
            && XLSX.SSF.is_date(cell.z)
          ) {
            try {
              value = XLSX.SSF.format(cell.z, cell.v);
            } catch {
              value = cell.v;
            }
          } else {
            value = cell.v;
          }
        }

        if (typeof value === 'string' && value === '') value = undefined;
        if (value !== undefined && value !== null) out.v = value;

        if (out.v === undefined && out.f === undefined) continue;
        if (!cellData[r]) cellData[r] = {};
        cellData[r][c] = out;
        maxRow = Math.max(maxRow, r);
        maxCol = Math.max(maxCol, c);
      }
    }
  }

  const rowCount = Math.min(MAX_IMPORT_ROWS, Math.max(DEFAULT_ROW_COUNT, maxRow + 1));
  const columnCount = Math.min(MAX_IMPORT_COLS, Math.max(DEFAULT_COL_COUNT, maxCol + 1));
  const sheetId = 'sheet-001';
  const snapshot = JSON.stringify({
    styles: {},
    sheetOrder: [sheetId],
    sheets: {
      [sheetId]: {
        id: sheetId,
        name: sheetName,
        rowCount,
        columnCount,
        cellData,
      },
    },
  });

  const baseName = file.name.replace(/^.*[\\/]/, '').replace(/\.(xlsx|xls)$/i, '').trim();
  const title = baseName || sheetName || '无标题表格';

  return { title, sheetName, snapshot };
}
