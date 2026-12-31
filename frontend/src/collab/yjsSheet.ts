import * as Y from 'yjs';

/**
 * Univer 开源核心 <-> Yjs 单元格协同适配层。
 *
 * 设计要点：
 * - 行/列以稳定 ID + 分数 order 存在 Y.Map 中，插入行列不会让已有单元格错位；
 * - 单元格以 `${rowId}:${colId}` 为 key 存在 Y.Map 中，值/公式/样式按字段合并；
 * - 本地 Univer 命令写入 Yjs，远端 Yjs 变更以 fromCollab 选项回放为 Univer 命令，避免回环；
 * - 存量 JSON 快照迁移使用内容哈希生成确定性 ID，多人同时首次打开也不会重复插入。
 */

const LOCAL_ORIGIN = 'univer-yjs-local';
const MIGRATION_ORIGIN = 'univer-yjs-migration';
const ORDER_STEP = 1000;

const CMD_SET_RANGE_VALUES = 'sheet.command.set-range-values';
const CMD_SET_STYLE = 'sheet.command.set-style';
const CMD_INSERT_ROW = 'sheet.command.insert-row';
const CMD_INSERT_COL = 'sheet.command.insert-col';
const CMD_REMOVE_ROW = 'sheet.command.remove-row';
const CMD_REMOVE_COL = 'sheet.command.remove-col';

// Univer Direction 枚举
const DIR_UP = 0;
const DIR_DOWN = 2;
const DIR_RIGHT = 1;
const DIR_LEFT = 3;

interface SheetMaps {
  rows: Y.Map<number>;
  cols: Y.Map<number>;
  cells: Y.Map<Y.Map<any>>;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function getSheetMaps(ydoc: Y.Doc): SheetMaps {
  const root = ydoc.getMap<any>('sheet');
  if (!root.get('rows') || !root.get('cols') || !root.get('cells')) {
    ydoc.transact(() => {
      if (!root.get('rows')) root.set('rows', new Y.Map<number>());
      if (!root.get('cols')) root.set('cols', new Y.Map<number>());
      if (!root.get('cells')) root.set('cells', new Y.Map<Y.Map<any>>());
    }, MIGRATION_ORIGIN);
  }
  return {
    rows: root.get('rows') as Y.Map<number>,
    cols: root.get('cols') as Y.Map<number>,
    cells: root.get('cells') as Y.Map<Y.Map<any>>,
  };
}

export function orderedIds(orderMap: Y.Map<number>): string[] {
  return Array.from(orderMap.entries())
    .sort((a, b) => (a[1] - b[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id]) => id);
}

function computeInsertOrder(orderMap: Y.Map<number>, ids: string[], index: number) {
  const prev = index > 0 ? (orderMap.get(ids[index - 1]) ?? 0) : 0;
  const maxOrder = ids.reduce((max, id) => Math.max(max, orderMap.get(id) ?? 0), 0);
  const next = index < ids.length ? (orderMap.get(ids[index]) ?? prev + ORDER_STEP) : maxOrder + ORDER_STEP;
  if (next - prev > 1) {
    return { base: Math.floor((prev + next) / 2), renumber: null as Map<string, number> | null };
  }
  const renumber = new Map<string, number>();
  ids.forEach((id, i) => renumber.set(id, (i + 1) * ORDER_STEP));
  return { base: index * ORDER_STEP + Math.floor(ORDER_STEP / 2), renumber };
}

function resolveStyle(style: any, workbookStyles: Record<string, any>): any {
  if (typeof style === 'string' || typeof style === 'number') {
    return workbookStyles?.[style] ?? null;
  }
  if (style && typeof style === 'object' && Object.keys(style).length > 0) {
    return style;
  }
  return null;
}

function writeCellFields(cellMap: Y.Map<any>, cell: any, workbookStyles: Record<string, any>) {
  const value = cell?.v ?? null;
  if (value !== null) cellMap.set('v', value);
  else cellMap.delete('v');

  const formula = cell?.f ?? null;
  if (formula !== null) cellMap.set('f', formula);
  else cellMap.delete('f');

  const style = resolveStyle(cell?.s, workbookStyles);
  if (style) cellMap.set('s', JSON.stringify(style));
  else cellMap.delete('s');
}

function cellFromMap(cellMap: Y.Map<any> | undefined): { v: any; f: any; s: any } {
  if (!cellMap) return { v: null, f: null, s: null };
  const sRaw = cellMap.get('s');
  let s: any = null;
  if (typeof sRaw === 'string' && sRaw) {
    try { s = JSON.parse(sRaw); } catch { s = null; }
  }
  return {
    v: cellMap.get('v') ?? null,
    f: cellMap.get('f') ?? null,
    s,
  };
}

function serializableCell(cell: any): string {
  return JSON.stringify({ v: cell?.v ?? null, f: cell?.f ?? null, s: cell?.s ?? null });
}

function getFirstSheetId(workbookData: any): string {
  return Object.keys(workbookData?.sheets || {})[0] || 'sheet-001';
}

/** 从 Yjs 构建 Univer 初始快照；若 Yjs 为空则用存量 JSON 快照幂等迁移。 */
export function createWorkbookDataFromYjs(ydoc: Y.Doc, getFallbackWorkbookData: () => any): any {
  const { rows, cols, cells } = getSheetMaps(ydoc);

  if (rows.size === 0 && cols.size === 0) {
    const fallback = getFallbackWorkbookData() || {};
    const sheetId = getFirstSheetId(fallback);
    const sheet = fallback.sheets?.[sheetId] || {};
    const rowCount = Math.max(1, Number(sheet.rowCount) || 1000);
    const colCount = Math.max(1, Number(sheet.columnCount) || 26);
    const hash = fnv1a(JSON.stringify(fallback));
    const rowIds = Array.from({ length: rowCount }, (_, i) => `r-${hash}-${i}`);
    const colIds = Array.from({ length: colCount }, (_, j) => `c-${hash}-${j}`);

    ydoc.transact(() => {
      rowIds.forEach((id, i) => rows.set(id, (i + 1) * ORDER_STEP));
      colIds.forEach((id, j) => cols.set(id, (j + 1) * ORDER_STEP));
      const cellData = sheet.cellData || {};
      Object.entries(cellData).forEach(([rStr, rowObj]) => {
        const r = Number(rStr);
        if (!rowIds[r] || !rowObj) return;
        Object.entries(rowObj as any).forEach(([cStr, cell]) => {
          const c = Number(cStr);
          if (!colIds[c] || !cell) return;
          const cellMap = new Y.Map<any>();
          writeCellFields(cellMap, cell, fallback.styles || {});
          cells.set(`${rowIds[r]}:${colIds[c]}`, cellMap);
        });
      });
      ydoc.getMap<any>('sheet').set('initHash', hash);
      if (!ydoc.getMap<any>('sheet').get('sheetName')) {
        ydoc.getMap<any>('sheet').set('sheetName', sheet.name || 'Sheet1');
      }
    }, MIGRATION_ORIGIN);

    return fallback;
  }

  const rowIds = orderedIds(rows);
  const colIds = orderedIds(cols);
  const rowIndex = new Map(rowIds.map((id, i) => [id, i]));
  const colIndex = new Map(colIds.map((id, i) => [id, i]));
  const cellData: Record<number, Record<number, any>> = {};

  cells.forEach((cellMap, key) => {
    const [rowId, colId] = key.split(':');
    const r = rowIndex.get(rowId);
    const c = colIndex.get(colId);
    if (r === undefined || c === undefined) return;
    const cell = cellFromMap(cellMap);
    if (cell.v === null && cell.s === null && cell.f === null) return;
    const entry: any = {};
    if (cell.v !== null) entry.v = cell.v;
    if (cell.f !== null) entry.f = cell.f;
    if (cell.s !== null) entry.s = cell.s;
    if (!cellData[r]) cellData[r] = {};
    cellData[r][c] = entry;
  });

  const sheetId = 'sheet-001';
  const sheetName = (ydoc.getMap<any>('sheet').get('sheetName') as string) || 'Sheet1';
  return {
    styles: {},
    sheetOrder: [sheetId],
    sheets: {
      [sheetId]: {
        id: sheetId,
        name: sheetName,
        rowCount: rowIds.length,
        columnCount: colIds.length,
        cellData,
      },
    },
  };
}

/** 只读导出规范化工作簿 JSON（与协同服务 sheetSnapshot.js 输出保持一致，不修改 Y.Doc） */
export function getSheetSnapshotJson(ydoc: Y.Doc): string {
  const root = ydoc.getMap('sheet');
  const rows = root.get('rows') as Y.Map<number> | undefined;
  const cols = root.get('cols') as Y.Map<number> | undefined;
  const cells = root.get('cells') as Y.Map<Y.Map<any>> | undefined;
  if (!rows || !cols || !cells || rows.size === 0) return '';

  const rowIds = orderedIds(rows);
  const colIds = orderedIds(cols);
  const rowIndex = new Map(rowIds.map((id, i) => [id, i]));
  const colIndex = new Map(colIds.map((id, i) => [id, i]));
  const cellData: Record<number, Record<number, any>> = {};

  const entries = Array.from(cells.entries()).sort((a, b) => {
    const [ra, ca] = a[0].split(':');
    const [rb, cb] = b[0].split(':');
    return ((rowIndex.get(ra) ?? 1e9) - (rowIndex.get(rb) ?? 1e9)) ||
           ((colIndex.get(ca) ?? 1e9) - (colIndex.get(cb) ?? 1e9));
  });
  for (const [key, cellMap] of entries) {
    const sep = key.indexOf(':');
    if (sep < 0) continue;
    const r = rowIndex.get(key.slice(0, sep));
    const c = colIndex.get(key.slice(sep + 1));
    if (r === undefined || c === undefined) continue;
    const cell = cellFromMap(cellMap);
    if (cell.v === null && cell.f === null && cell.s === null) continue;
    const entry: any = {};
    if (cell.v !== null) entry.v = cell.v;
    if (cell.f !== null) entry.f = cell.f;
    if (cell.s !== null) entry.s = cell.s;
    if (!cellData[r]) cellData[r] = {};
    cellData[r][c] = entry;
  }

  const sheetId = 'sheet-001';
  return JSON.stringify({
    styles: {},
    sheetOrder: [sheetId],
    sheets: {
      [sheetId]: {
        id: sheetId,
        name: (root.get('sheetName') as string) || 'Sheet1',
        rowCount: rowIds.length,
        columnCount: colIds.length,
        cellData,
      },
    },
  });
}

/** 用历史版本的工作簿 JSON 在单 Yjs 事务内替换表格内容，实时广播给所有协作者（含本地视图回放） */
export function restoreSheetSnapshotToYDoc(ydoc: Y.Doc, snapshotJson: string, title?: string): void {
  const parsed = JSON.parse(snapshotJson);
  if (!parsed || typeof parsed !== 'object' || !parsed.sheets) {
    throw new Error('版本内容不是有效的表格快照');
  }
  const order: string[] = Array.isArray(parsed.sheetOrder) ? parsed.sheetOrder : [];
  const firstSheetId = (order.find(id => parsed.sheets[id]) || Object.keys(parsed.sheets)[0]) as string;
  const sheet = parsed.sheets[firstSheetId] || {};
  const workbookStyles = parsed.styles || {};

  const flatCells: Array<{ r: number; c: number; cell: any }> = [];
  const rawCellData = sheet.cellData || {};
  if (Array.isArray(rawCellData)) {
    rawCellData.forEach((rowObj: any, r: number) => {
      if (!rowObj) return;
      Object.entries(rowObj).forEach(([cStr, cell]) => {
        const c = Number(cStr);
        if (Number.isInteger(c)) flatCells.push({ r, c, cell });
      });
    });
  } else {
    Object.entries(rawCellData).forEach(([rStr, rowObj]) => {
      if (!rowObj || typeof rowObj !== 'object') return;
      Object.entries(rowObj as any).forEach(([cStr, cell]) => {
        const r = Number(rStr);
        const c = Number(cStr);
        if (Number.isInteger(r) && Number.isInteger(c)) flatCells.push({ r, c, cell });
      });
    });
  }

  let maxR = 0;
  let maxC = 0;
  const normalizedCells = flatCells.map(({ r, c, cell }) => {
    const v = cell?.v ?? null;
    const f = cell?.f ?? null;
    const s = resolveStyle(cell?.s, workbookStyles);
    maxR = Math.max(maxR, r);
    maxC = Math.max(maxC, c);
    return { r, c, v, f, s };
  }).filter(c => c.r >= 0 && c.c >= 0 && (c.v !== null || c.f !== null || c.s !== null));

  const targetRowCount = Math.max(1, Math.min(100000, Math.max(Number(sheet.rowCount) || 0, maxR + 1)));
  const targetColCount = Math.max(1, Math.min(10000, Math.max(Number(sheet.columnCount) || 0, maxC + 1)));

  const { rows, cols, cells } = getSheetMaps(ydoc);
  const oldRowIds = orderedIds(rows);
  const oldColIds = orderedIds(cols);
  const nextRowIds = Array.from({ length: targetRowCount }, (_, i) => i < oldRowIds.length ? oldRowIds[i] : uid('r'));
  const nextColIds = Array.from({ length: targetColCount }, (_, i) => i < oldColIds.length ? oldColIds[i] : uid('c'));

  ydoc.transact(() => {
    nextRowIds.forEach((id, i) => {
      if (rows.get(id) !== (i + 1) * ORDER_STEP) rows.set(id, (i + 1) * ORDER_STEP);
    });
    oldRowIds.slice(targetRowCount).forEach(id => rows.delete(id));

    nextColIds.forEach((id, i) => {
      if (cols.get(id) !== (i + 1) * ORDER_STEP) cols.set(id, (i + 1) * ORDER_STEP);
    });
    oldColIds.slice(targetColCount).forEach(id => cols.delete(id));

    const desired = new Map<string, any>();
    normalizedCells.forEach(({ r, c, v, f, s }) => {
      const rowId = nextRowIds[r];
      const colId = nextColIds[c];
      if (!rowId || !colId) return;
      desired.set(`${rowId}:${colId}`, { v, f, s });
    });

    Array.from(cells.keys()).forEach((key) => {
      if (!desired.has(key)) cells.delete(key);
    });
    desired.forEach((cell, key) => {
      let cellMap = cells.get(key);
      if (!cellMap) {
        cellMap = new Y.Map<any>();
        cells.set(key, cellMap);
      }
      writeCellFields(cellMap, cell, {});
    });

    const sheetName = sheet.name || 'Sheet1';
    const root = ydoc.getMap('sheet');
    if (root.get('sheetName') !== sheetName) root.set('sheetName', sheetName);
    if (title !== undefined) ydoc.getMap('meta').set('title', title);
  }, 'version-restore');
}

function normalizeSetRangeValues(params: any): Array<{ r: number; c: number; cell: any }> {
  const { value, range } = params || {};
  const out: Array<{ r: number; c: number; cell: any }> = [];
  if (!value) return out;

  if (Array.isArray(value)) {
    const startRow = range?.startRow ?? 0;
    const startCol = range?.startColumn ?? 0;
    value.forEach((row, ri) => {
      if (Array.isArray(row)) {
        row.forEach((cell, ci) => {
          if (cell != null) out.push({ r: startRow + ri, c: startCol + ci, cell });
        });
      }
    });
  } else if (typeof value === 'object' && !('v' in value) && !('f' in value) && !('s' in value)) {
    Object.entries(value).forEach(([rStr, rowObj]) => {
      if (!rowObj || typeof rowObj !== 'object') return;
      Object.entries(rowObj as any).forEach(([cStr, cell]) => {
        if (cell != null) out.push({ r: Number(rStr), c: Number(cStr), cell });
      });
    });
  } else {
    const r = value.row ?? value.r ?? range?.startRow ?? 0;
    const c = value.column ?? value.c ?? range?.startColumn ?? 0;
    out.push({ r, c, cell: value });
  }
  return out;
}

function updateCellMap(
  ydoc: Y.Doc,
  cells: Y.Map<Y.Map<any>>,
  rowIds: string[],
  colIds: string[],
  r: number,
  c: number,
  updater: (cellMap: Y.Map<any>) => void,
) {
  const rowId = rowIds[r];
  const colId = colIds[c];
  if (!rowId || !colId) return;
  const key = `${rowId}:${colId}`;
  ydoc.transact(() => {
    let cellMap = cells.get(key);
    if (!cellMap) {
      cellMap = new Y.Map<any>();
      cells.set(key, cellMap);
    }
    updater(cellMap);
    const normalized = cellFromMap(cellMap);
    if (normalized.v === null && normalized.f === null && normalized.s === null) cells.delete(key);
  }, LOCAL_ORIGIN);
}

function diffOrderedIds(local: string[], target: string[]) {
  let start = 0;
  while (start < local.length && start < target.length && local[start] === target[start]) start += 1;
  let endLocal = local.length;
  let endTarget = target.length;
  while (endLocal > start && endTarget > start && local[endLocal - 1] === target[endTarget - 1]) {
    endLocal -= 1;
    endTarget -= 1;
  }
  return {
    start,
    removeCount: endLocal - start,
    insertCount: endTarget - start,
    inserted: target.slice(start, endTarget),
  };
}

/** 挂载双向同步，返回销毁函数。调用前需保证 Univer workbook 已创建且 Yjs 已同步完成。 */
export function attachUniverYjsAdapter({
  ydoc,
  univerAPI,
  isReadOnly,
}: {
  ydoc: Y.Doc;
  univerAPI: any;
  isReadOnly?: () => boolean;
}): () => void {
  const { rows, cols, cells } = getSheetMaps(ydoc);
  let applyingRemote = false;
  let remoteTimer: ReturnType<typeof setTimeout> | null = null;
  let localRowIds = orderedIds(rows);
  let localColIds = orderedIds(cols);

  const getTarget = () => {
    const workbook = univerAPI.getActiveWorkbook?.();
    const sheet = workbook?.getActiveSheet?.();
    if (!workbook || !sheet) return null;
    return { workbook, sheet, unitId: workbook.getId(), subUnitId: sheet.getSheetId() };
  };

  // 公式单元格的缓存计算值同步：Univer 输入公式时命令只携带 f，
  // 计算结果不经过 SetRangeValues 命令，需要延迟从 Univer 回读并写回 Yjs，
  // 否则导出（Excel/PDF）只能拿到公式文本而不是计算结果。
  const pendingValueSync = new Map<string, number>();
  let valueSyncTimer: ReturnType<typeof setTimeout> | null = null;

  const syncComputedValues = () => {
    valueSyncTimer = null;
    if (pendingValueSync.size === 0) return;
    const target = getTarget();
    if (!target) {
      pendingValueSync.clear();
      return;
    }
    const { sheet } = target;
    const rowIds = orderedIds(rows);
    const colIds = orderedIds(cols);
    const rowIndex = new Map(rowIds.map((id, i) => [id, i]));
    const colIndex = new Map(colIds.map((id, i) => [id, i]));

    const updates: Array<{ cellMap: Y.Map<any>; value: unknown }> = [];
    const retries: string[] = [];
    for (const [key, attempt] of Array.from(pendingValueSync.entries())) {
      pendingValueSync.delete(key);
      const sep = key.indexOf(':');
      if (sep < 0) continue;
      const r = rowIndex.get(key.slice(0, sep));
      const c = colIndex.get(key.slice(sep + 1));
      if (r === undefined || c === undefined) continue;
      const cellMap = cells.get(key);
      if (!cellMap || !cellMap.get('f')) continue;
      let value: unknown = null;
      try {
        const range = sheet.getRange(r, c);
        value = range ? range.getValue() : null;
      } catch {
        continue;
      }
      if (value === null || value === undefined) {
        // 公式可能尚未完成计算，有限次重试
        if (attempt < 3) retries.push(key);
        continue;
      }
      if (typeof value === 'object') continue;
      const current = cellMap.get('v');
      if (current === value) continue;
      updates.push({ cellMap, value });
    }

    if (retries.length) {
      retries.forEach((key) => pendingValueSync.set(key, (pendingValueSync.get(key) ?? 0) + 1));
      valueSyncTimer = setTimeout(syncComputedValues, 1000);
    }
    if (!updates.length) return;
    ydoc.transact(() => {
      updates.forEach(({ cellMap, value }) => cellMap.set('v', value));
    }, LOCAL_ORIGIN);
  };

  const scheduleValueSync = (keys: Iterable<string>) => {
    let added = false;
    for (const key of keys) {
      if (!pendingValueSync.has(key)) pendingValueSync.set(key, 0);
      added = true;
    }
    if (!added) return;
    if (valueSyncTimer) clearTimeout(valueSyncTimer);
    valueSyncTimer = setTimeout(syncComputedValues, 600);
  };

  const applyRemote = async () => {
    const target = getTarget();
    if (!target || applyingRemote) return;
    const { sheet, unitId, subUnitId } = target;
    const rowIds = orderedIds(rows);
    const colIds = orderedIds(cols);
    const curRows = sheet.getMaxRows();
    const curCols = sheet.getMaxColumns();

    applyingRemote = true;
    try {
      const rowDiff = diffOrderedIds(localRowIds, rowIds);
      if (rowDiff.removeCount > 0) {
        await univerAPI.executeCommand(
          CMD_REMOVE_ROW,
          {
            unitId,
            subUnitId,
            range: {
              startRow: rowDiff.start,
              endRow: rowDiff.start + rowDiff.removeCount - 1,
              startColumn: 0,
              endColumn: Math.max(curCols - 1, 0),
            },
          },
          { fromCollab: true },
        );
      }
      if (rowDiff.insertCount > 0) {
        const direction = rowDiff.start >= curRows - rowDiff.removeCount ? DIR_DOWN : DIR_UP;
        await univerAPI.executeCommand(
          CMD_INSERT_ROW,
          {
            unitId,
            subUnitId,
            range: {
              startRow: rowDiff.start,
              endRow: rowDiff.start + rowDiff.insertCount - 1,
              startColumn: 0,
              endColumn: Math.max(curCols - 1, 0),
            },
            direction,
          },
          { fromCollab: true },
        );
      }
      localRowIds = [...rowIds];

      const colDiff = diffOrderedIds(localColIds, colIds);
      if (colDiff.removeCount > 0) {
        await univerAPI.executeCommand(
          CMD_REMOVE_COL,
          {
            unitId,
            subUnitId,
            range: {
              startColumn: colDiff.start,
              endColumn: colDiff.start + colDiff.removeCount - 1,
              startRow: 0,
              endRow: Math.max(rowIds.length - 1, 0),
            },
          },
          { fromCollab: true },
        );
      }
      if (colDiff.insertCount > 0) {
        const direction = colDiff.start >= curCols - colDiff.removeCount ? DIR_RIGHT : DIR_LEFT;
        await univerAPI.executeCommand(
          CMD_INSERT_COL,
          {
            unitId,
            subUnitId,
            range: {
              startColumn: colDiff.start,
              endColumn: colDiff.start + colDiff.insertCount - 1,
              startRow: 0,
              endRow: Math.max(rowIds.length - 1, 0),
            },
            direction,
          },
          { fromCollab: true },
        );
      }
      localColIds = [...colIds];

      const rowIndex = new Map(rowIds.map((id, i) => [id, i]));
      const colIndex = new Map(colIds.map((id, i) => [id, i]));
      const expected = new Map<string, { v: any; f: any; s: any }>();
      cells.forEach((cellMap, key) => {
        const [rowId, colId] = key.split(':');
        const r = rowIndex.get(rowId);
        const c = colIndex.get(colId);
        if (r === undefined || c === undefined) return;
        const cell = cellFromMap(cellMap);
        if (cell.v !== null || cell.f !== null || cell.s !== null) expected.set(`${r}:${c}`, cell);
      });

      const workbookSnapshot = target.workbook.getSnapshot();
      const currentCellData = workbookSnapshot?.sheets?.[subUnitId]?.cellData || {};
      const styles = workbookSnapshot?.styles || {};
      const keys = new Set<string>(expected.keys());
      Object.entries(currentCellData).forEach(([rStr, rowObj]) => {
        if (!rowObj || typeof rowObj !== 'object') return;
        Object.keys(rowObj as any).forEach((cStr) => keys.add(`${rStr}:${cStr}`));
      });

      const diff: Record<number, Record<number, any>> = {};
      keys.forEach((key) => {
        const [rStr, cStr] = key.split(':');
        const r = Number(rStr);
        const c = Number(cStr);
        if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0) return;
        const curRaw = currentCellData[r]?.[c] || {};
        const current = { v: curRaw.v ?? null, f: curRaw.f ?? null, s: resolveStyle(curRaw.s, styles) };
        const want = expected.get(key) || { v: null, f: null, s: null };
        if (serializableCell(current) !== serializableCell(want)) {
          if (!diff[r]) diff[r] = {};
          diff[r][c] = { v: want.v, f: want.f, s: want.s };
        }
      });

      if (Object.keys(diff).length > 0) {
        await univerAPI.executeCommand(
          CMD_SET_RANGE_VALUES,
          { unitId, subUnitId, value: diff },
          { fromCollab: true },
        );
        const syncKeys: string[] = [];
        Object.entries(diff).forEach(([rStr, rowObj]) => {
          Object.entries(rowObj as Record<string, any>).forEach(([cStr, cell]) => {
            if (cell && typeof cell.f === 'string' && cell.f.trim()) {
              const rowId = rowIds[Number(rStr)];
              const colId = colIds[Number(cStr)];
              if (rowId && colId) syncKeys.push(`${rowId}:${colId}`);
            }
          });
        });
        scheduleValueSync(syncKeys);
      }
    } catch (err) {
      console.warn('[YjsSheet] 远端同步失败:', err);
    } finally {
      applyingRemote = false;
    }
  };

  const scheduleRemoteApply = (transaction: Y.Transaction) => {
    if (transaction.origin === LOCAL_ORIGIN || transaction.origin === MIGRATION_ORIGIN) return;
    if (remoteTimer) clearTimeout(remoteTimer);
    remoteTimer = setTimeout(applyRemote, 20);
  };

  const onCommandExecuted = (event: any) => {
    if (applyingRemote || event.options?.fromCollab || event.options?.onlyLocal) return;
    if (isReadOnly?.()) {
      // 只读用户本地误操作：不写入 Y.Doc，并用当前 Yjs 真值回弹覆盖本地视图
      scheduleRemoteApply({ origin: 'readonly-revert' } as unknown as Y.Transaction);
      return;
    }
    const target = getTarget();
    if (!target) return;
    const params = event.params || {};
    if (params.unitId && params.unitId !== target.unitId) return;
    if (params.subUnitId && params.subUnitId !== target.subUnitId) return;

    const rowIds = localRowIds;
    const colIds = localColIds;
    const styles = target.workbook.getSnapshot()?.styles || {};
    const id = event.id;

    if (id === CMD_SET_RANGE_VALUES) {
      const syncKeys: string[] = [];
      normalizeSetRangeValues(params).forEach(({ r, c, cell }) => {
        updateCellMap(ydoc, cells, rowIds, colIds, r, c, (cellMap) => writeCellFields(cellMap, cell, styles));
        if (cell && typeof cell.f === 'string' && cell.f.trim()) {
          const rowId = rowIds[r];
          const colId = colIds[c];
          if (rowId && colId) syncKeys.push(`${rowId}:${colId}`);
        }
      });
      scheduleValueSync(syncKeys);
    } else if (id === CMD_SET_STYLE) {
      const { range, style } = params;
      if (!range || !style?.type) return;
      const startRow = range.startRow ?? 0;
      const startCol = range.startColumn ?? 0;
      const endRow = range.endRow ?? startRow;
      const endCol = range.endColumn ?? startCol;
      const matrix = Array.isArray(style.value) ? style.value : null;
      for (let r = startRow; r <= endRow; r += 1) {
        for (let c = startCol; c <= endCol; c += 1) {
          const val = matrix ? matrix[r - startRow]?.[c - startCol] : style.value;
          if (val === undefined) continue;
          updateCellMap(
            ydoc,
            cells,
            rowIds,
            colIds,
            r,
            c,
            (cellMap) => {
              const current = cellFromMap(cellMap);
              const nextStyle = { ...(current.s || {}), [style.type]: val };
              cellMap.set('s', JSON.stringify(nextStyle));
            },
          );
        }
      }
    } else if (id === CMD_INSERT_ROW) {
      const range = params.range || {};
      const count = Math.max(1, (range.endRow ?? range.startRow) - range.startRow + 1);
      const at = Math.max(0, Math.min(range.startRow ?? 0, rowIds.length));
      const { base, renumber } = computeInsertOrder(rows, rowIds, at);
      const newIds = Array.from({ length: count }, () => uid('r'));
      ydoc.transact(() => {
        if (renumber) renumber.forEach((order, rowId) => rows.set(rowId, order));
        newIds.forEach((newId, k) => rows.set(newId, base + k));
      }, LOCAL_ORIGIN);
      localRowIds = [...rowIds.slice(0, at), ...newIds, ...rowIds.slice(at)];
    } else if (id === CMD_INSERT_COL) {
      const range = params.range || {};
      const count = Math.max(1, (range.endColumn ?? range.startColumn) - range.startColumn + 1);
      const at = Math.max(0, Math.min(range.startColumn ?? 0, colIds.length));
      const { base, renumber } = computeInsertOrder(cols, colIds, at);
      const newIds = Array.from({ length: count }, () => uid('c'));
      ydoc.transact(() => {
        if (renumber) renumber.forEach((order, colId) => cols.set(colId, order));
        newIds.forEach((newId, k) => cols.set(newId, base + k));
      }, LOCAL_ORIGIN);
      localColIds = [...colIds.slice(0, at), ...newIds, ...colIds.slice(at)];
    } else if (id === CMD_REMOVE_ROW) {
      const range = params.range || {};
      const at = Math.max(0, range.startRow ?? 0);
      const count = Math.max(1, (range.endRow ?? at) - at + 1);
      const removed = rowIds.slice(at, at + count);
      ydoc.transact(() => {
        removed.forEach((rowId) => {
          rows.delete(rowId);
          colIds.forEach((colId) => cells.delete(`${rowId}:${colId}`));
        });
      }, LOCAL_ORIGIN);
      localRowIds = [...rowIds.slice(0, at), ...rowIds.slice(at + count)];
    } else if (id === CMD_REMOVE_COL) {
      const range = params.range || {};
      const at = Math.max(0, range.startColumn ?? 0);
      const count = Math.max(1, (range.endColumn ?? at) - at + 1);
      const removed = colIds.slice(at, at + count);
      ydoc.transact(() => {
        removed.forEach((colId) => {
          cols.delete(colId);
          rowIds.forEach((rowId) => cells.delete(`${rowId}:${colId}`));
        });
      }, LOCAL_ORIGIN);
      localColIds = [...colIds.slice(0, at), ...colIds.slice(at + count)];
    }
  };

  const commandDisposable = univerAPI.addEvent(univerAPI.Event.CommandExecuted, onCommandExecuted);
  const observeRows = (event: Y.YMapEvent<number>, transaction: Y.Transaction) => scheduleRemoteApply(transaction);
  const observeCols = (event: Y.YMapEvent<number>, transaction: Y.Transaction) => scheduleRemoteApply(transaction);
  const observeCells = (events: Y.YEvent<any>[], transaction: Y.Transaction) => scheduleRemoteApply(transaction);
  rows.observe(observeRows);
  cols.observe(observeCols);
  cells.observeDeep(observeCells);

  // 打开已有表格时，回填历史数据里缺失的公式计算值
  const initialFormulaKeys: string[] = [];
  cells.forEach((cellMap, key) => {
    const v = cellMap.get('v');
    if (cellMap.get('f') && (v === null || v === undefined)) initialFormulaKeys.push(key);
  });
  scheduleValueSync(initialFormulaKeys);

  return () => {
    if (remoteTimer) clearTimeout(remoteTimer);
    if (valueSyncTimer) clearTimeout(valueSyncTimer);
    commandDisposable?.dispose?.();
    rows.unobserve(observeRows);
    cols.unobserve(observeCols);
    cells.unobserveDeep(observeCells);
  };
}
