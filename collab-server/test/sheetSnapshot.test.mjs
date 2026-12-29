import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { serializeSheetToJson } from '../src/sheetSnapshot.js';
import { createPersistence } from '../src/persistence.js';

function makeSheetDoc() {
  const doc = new Y.Doc();
  const root = doc.getMap('sheet');
  const rows = new Y.Map();
  const cols = new Y.Map();
  const cells = new Y.Map();
  doc.transact(() => {
    root.set('rows', rows);
    root.set('cols', cols);
    root.set('cells', cells);
    root.set('sheetName', '预算表');
    // 故意逆序插入验证按分数排序
    rows.set('r2', 2000);
    rows.set('r1', 1000);
    cols.set('c2', 2000);
    cols.set('c1', 1000);
    const a1 = new Y.Map();
    a1.set('v', '项目');
    cells.set('r1:c1', a1);
    const b2 = new Y.Map();
    b2.set('f', '=SUM(A2:A5)');
    b2.set('s', JSON.stringify({ bb: { cl: { rgb: '#ff0000' } } }));
    cells.set('r2:c2', b2);
  });
  return doc;
}

test('serializeSheetToJson: 未初始化行列返回 null', () => {
  const doc = new Y.Doc();
  assert.equal(serializeSheetToJson(doc), null);
});

test('serializeSheetToJson: 按分数排序行列、保留公式与解析样式 JSON', () => {
  const doc = makeSheetDoc();
  const raw = serializeSheetToJson(doc);
  const parsed = JSON.parse(raw);
  const sheet = parsed.sheets['sheet-001'];
  assert.equal(sheet.name, '预算表');
  assert.equal(sheet.rowCount, 2);
  assert.equal(sheet.columnCount, 2);
  assert.deepEqual(sheet.cellData[0][0], { v: '项目' });
  assert.equal(sheet.cellData[1][1].f, '=SUM(A2:A5)');
  assert.deepEqual(sheet.cellData[1][1].s, { bb: { cl: { rgb: '#ff0000' } } });
  // 纯公式无缓存值单元格必须保留 v 不写入（v 为 null 时不写 v 键）
  assert.equal('v' in sheet.cellData[1][1], false);
});

test('persistence.storeState: spreadsheet 在同一事务写 note_yjs_states 与 notes.content', async () => {
  const executed = [];
  const fakeConn = {
    async beginTransaction() { executed.push('BEGIN'); },
    async commit() { executed.push('COMMIT'); },
    async rollback() { executed.push('ROLLBACK'); },
    release() {},
    async execute(sql, params) {
      executed.push({ sql, params });
      if (sql.includes('SELECT note_type')) return [[{ note_type: 'spreadsheet' }]];
      return [{ affectedRows: 1 }];
    },
  };
  const pool = { async getConnection() { return fakeConn; } };
  const doc = makeSheetDoc();
  doc.getMap('meta').set('title', '我的预算标题');

  await createPersistence(pool).storeState('42', doc);

  assert.equal(executed[0], 'BEGIN');
  assert.equal(executed[executed.length - 1], 'COMMIT');
  const updates = executed.filter(e => typeof e === 'object' && e.sql.includes('UPDATE notes SET'));
  assert.equal(updates.length, 1);
  const [contentParam, , plainTextParam, , titleParam] = updates[0].params;
  assert.equal(titleParam, '我的预算标题');
  assert.equal(JSON.parse(contentParam).sheets['sheet-001'].cellData[1][1].f, '=SUM(A2:A5)');
  assert.ok(plainTextParam.includes('=SUM(A2:A5)'));
  assert.ok(!plainTextParam.includes('cellData'));
});
