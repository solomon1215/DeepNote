/**
 * 将权威 Y.Doc 中的表格数据（sheet Map）序列化为规范化工作簿 JSON 字符串。
 * 与前端 yjsSheet.ts 的 getSheetSnapshotJson 保持完全相同的字段与键顺序，
 * 以便手动存档（前端序列化）与落盘 notes.content（协同端序列化）的 SHA-256 去重哈希一致。
 */
export function serializeSheetToJson(document) {
  const root = document.getMap('sheet');
  const rows = root.get('rows');
  const cols = root.get('cols');
  const cells = root.get('cells');
  if (!rows || !cols || !cells || typeof rows.entries !== 'function' || rows.size === 0) {
    return null;
  }

  const rowEntries = Array.from(rows.entries()).sort((a, b) => (a[1] - b[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const colEntries = Array.from(cols.entries()).sort((a, b) => (a[1] - b[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const rowIndex = new Map(rowEntries.map(([id], i) => [id, i]));
  const colIndex = new Map(colEntries.map(([id], i) => [id, i]));

  const sortedCells = Array.from(cells.entries()).sort((a, b) => {
    const [ra, ca] = a[0].split(':');
    const [rb, cb] = b[0].split(':');
    const ia = rowIndex.get(ra);
    const ib = rowIndex.get(rb);
    const ja = colIndex.get(ca);
    const jb = colIndex.get(cb);
    return ((ia ?? 1e9) - (ib ?? 1e9)) || ((ja ?? 1e9) - (jb ?? 1e9));
  });

  const cellData = {};
  for (const [key, cellMap] of sortedCells) {
    if (!cellMap || typeof cellMap.get !== 'function') continue;
    const sep = key.indexOf(':');
    if (sep < 0) continue;
    const r = rowIndex.get(key.slice(0, sep));
    const c = colIndex.get(key.slice(sep + 1));
    if (r === undefined || c === undefined) continue;

    const v = cellMap.get('v') ?? null;
    const f = cellMap.get('f') ?? null;
    const sRaw = cellMap.get('s');
    let s = null;
    if (typeof sRaw === 'string' && sRaw) {
      try { s = JSON.parse(sRaw); } catch { s = null; }
    } else if (sRaw && typeof sRaw === 'object') {
      s = sRaw;
    }
    if (v === null && f === null && s === null) continue;

    const entry = {};
    if (v !== null) entry.v = v;
    if (f !== null) entry.f = f;
    if (s !== null) entry.s = s;
    if (!cellData[r]) cellData[r] = {};
    cellData[r][c] = entry;
  }

  const sheetName = root.get('sheetName');
  const name = typeof sheetName === 'string' && sheetName ? sheetName : 'Sheet1';
  return JSON.stringify({
    styles: {},
    sheetOrder: ['sheet-001'],
    sheets: {
      'sheet-001': {
        id: 'sheet-001',
        name,
        rowCount: rowEntries.length,
        columnCount: colEntries.length,
        cellData,
      },
    },
  });
}
