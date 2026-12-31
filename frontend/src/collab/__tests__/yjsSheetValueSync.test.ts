import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { getSheetMaps, getSheetSnapshotJson } from '../yjsSheet';
import { attachUniverYjsAdapter } from '../yjsSheet';

const ORDER_STEP = 1000;

function buildYdoc(rows = 3, cols = 3) {
  const ydoc = new Y.Doc();
  const { rows: rowMap, cols: colMap } = getSheetMaps(ydoc);
  for (let r = 0; r < rows; r += 1) rowMap.set(`r${r}`, (r + 1) * ORDER_STEP);
  for (let c = 0; c < cols; c += 1) colMap.set(`c${c}`, (c + 1) * ORDER_STEP);
  return ydoc;
}

function createFakeUniverAPI(computed: Record<string, unknown>) {
  const handlers: Record<string, Array<(event: any) => void>> = {};
  const sheet = {
    getSheetId: () => 'sheet-001',
    getMaxRows: () => 3,
    getMaxColumns: () => 3,
    getRange: (r: number, c: number) => ({
      getValue: () => (computed[`${r},${c}`] ?? null),
    }),
  };
  const workbook = {
    getId: () => 'unit-1',
    getActiveSheet: () => sheet,
    getSnapshot: () => ({ styles: {}, sheets: { 'sheet-001': { cellData: {} } } }),
  };
  const api = {
    Event: { CommandExecuted: 'CommandExecuted' },
    addEvent: (_name: string, cb: (event: any) => void) => {
      if (!handlers.CommandExecuted) handlers.CommandExecuted = [];
      handlers.CommandExecuted.push(cb);
      return { dispose: () => {} };
    },
    executeCommand: async () => undefined,
    getActiveWorkbook: () => workbook,
  };
  return { api, handlers };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function dispatchSetRangeValues(api: ReturnType<typeof createFakeUniverAPI>, value: unknown) {
  api.handlers.CommandExecuted.forEach((cb) => {
    cb({
      id: 'sheet.command.set-range-values',
      params: { unitId: 'unit-1', subUnitId: 'sheet-001', value },
      options: {},
    });
  });
}

describe('yjsSheet 公式计算值同步', () => {
  it('本地输入公式后自动回读计算值写入 Yjs', async () => {
    const ydoc = buildYdoc();
    const fake = createFakeUniverAPI({ '1,1': 6 });
    const detach = attachUniverYjsAdapter({ ydoc, univerAPI: fake.api as any });

    dispatchSetRangeValues(fake, { 1: { 1: { f: '=SUM(A1:B1)' } } });
    await sleep(1100);

    const snapshot = JSON.parse(getSheetSnapshotJson(ydoc));
    const cell = snapshot.sheets['sheet-001'].cellData[1][1];
    expect(cell.f).toBe('=SUM(A1:B1)');
    expect(cell.v).toBe(6);
    detach();
    ydoc.destroy();
  });

  it('打开已有表格时回填缺失的公式计算值', async () => {
    const ydoc = buildYdoc();
    const { cells } = getSheetMaps(ydoc);
    const cellMap = new Y.Map<any>();
    ydoc.transact(() => {
      cellMap.set('f', '=1+1');
      cells.set('r0:c0', cellMap);
    });

    const fake = createFakeUniverAPI({ '0,0': 2 });
    const detach = attachUniverYjsAdapter({ ydoc, univerAPI: fake.api as any });
    await sleep(1100);

    const snapshot = JSON.parse(getSheetSnapshotJson(ydoc));
    expect(snapshot.sheets['sheet-001'].cellData[0][0].v).toBe(2);
    detach();
    ydoc.destroy();
  });
});
