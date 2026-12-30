import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import * as Y from 'yjs';
import { importFromExcel, importFromMarkdown } from '../importUtils';
import { getSheetSnapshotJson, restoreSheetSnapshotToYDoc } from '../../collab/yjsSheet';

function makeWorkbookFile(workbook: XLSX.WorkBook, filename: string) {
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new File([buffer], filename, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

describe('importUtils', () => {
  it('importFromMarkdown 取首个非空行作标题并解析正文', async () => {
    const file = new File(['# 笔记标题\n\n**加粗**内容\n\n- 列表项'], 'note.md', { type: 'text/markdown' });

    const result = await importFromMarkdown(file);

    expect(result.title).toBe('笔记标题');
    expect(result.content).toContain('<strong>加粗</strong>内容');
    expect(result.content).toContain('<li>列表项</li>');
  });

  it('importFromMarkdown 无标题行时返回 Untitled', async () => {
    const file = new File(['\n\n只有正文'], 'note.md', { type: 'text/markdown' });

    const result = await importFromMarkdown(file);

    expect(result.title).toBe('只有正文');
    expect(result.content).toContain('只有正文');
  });

  it('importFromMarkdown 空文件返回 Untitled', async () => {
    const result = await importFromMarkdown(new File([''], 'empty.md', { type: 'text/markdown' }));
    expect(result.title).toBe('Untitled');
    expect(result.content.trim()).toBe('');
  });

  it('importFromExcel 导入首个工作表的值、公式并生成工作簿快照', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['名称', '数量', '金额'],
      ['苹果', 12, 36],
      ['香蕉', 8, 16],
    ]);
    // B3 为公式，带缓存值 24
    worksheet.B3 = { t: 'n', v: 24, f: 'B2*2' };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '库存');
    const file = makeWorkbookFile(workbook, '销售数据.xlsx');

    const result = await importFromExcel(file);

    expect(result.title).toBe('销售数据');
    expect(result.sheetName).toBe('库存');
    const parsed = JSON.parse(result.snapshot);
    expect(parsed.sheetOrder).toEqual(['sheet-001']);
    const sheet = parsed.sheets['sheet-001'];
    expect(sheet.name).toBe('库存');
    expect(sheet.rowCount).toBe(1000);
    expect(sheet.columnCount).toBe(26);
    expect(sheet.cellData[0][0].v).toBe('名称');
    expect(sheet.cellData[1][1].v).toBe(12);
    expect(sheet.cellData[2][2].v).toBe(16);
    expect(sheet.cellData[2][1].v).toBe(24);
    expect(sheet.cellData[2][1].f).toBe('=B2*2');
  });

  it('importFromExcel 日期格式单元格转为可读文本', async () => {
    const worksheet: XLSX.WorkSheet = {
      A1: { t: 'n', v: 45292, z: 'yyyy-mm-dd' },
      '!ref': 'A1:A1',
    };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '日期');
    const file = makeWorkbookFile(workbook, '日程.xlsx');

    const result = await importFromExcel(file);

    const sheet = JSON.parse(result.snapshot).sheets['sheet-001'];
    expect(sheet.cellData[0][0].v).toBe('2024-01-01');
  });

  it('importFromExcel 导入结果可写入 Yjs 并回读一致', async () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['项目', '进度'],
      ['设计', '完成'],
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, '项目表');
    const file = makeWorkbookFile(workbook, '周报.xlsx');

    const result = await importFromExcel(file);
    const ydoc = new Y.Doc();
    restoreSheetSnapshotToYDoc(ydoc, result.snapshot, result.title);
    const restored = JSON.parse(getSheetSnapshotJson(ydoc));

    expect(ydoc.getMap('meta').get('title')).toBe('周报');
    const sheet = restored.sheets['sheet-001'];
    expect(sheet.name).toBe('项目表');
    expect(sheet.cellData[0][0].v).toBe('项目');
    expect(sheet.cellData[1][1].v).toBe('完成');
    expect(restored.sheetOrder).toEqual(['sheet-001']);
    ydoc.destroy();
  });

  it('importFromExcel 拒绝非 Excel 扩展名与损坏文件', async () => {
    await expect(importFromExcel(new File(['text'], 'note.txt'))).rejects.toThrow('不是有效的 Excel 文件');
    await expect(importFromExcel(new File(['not an excel file'], 'broken.xlsx'))).rejects.toThrow();
  });
});
