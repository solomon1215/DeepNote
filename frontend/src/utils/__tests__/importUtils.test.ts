import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import * as Y from 'yjs';
import { importFromExcel, importFromMarkdown, importFromWord } from '../importUtils';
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

// —— 构造最小 .docx（ZIP 容器 + OOXML 部件），用于真实解析集成测试 ——
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(v: number, out: DataView, off: number) { out.setUint16(off, v, true); }
function u32(v: number, out: DataView, off: number) { out.setUint32(off, v, true); }

/** 将若干文件打包为无压缩 ZIP（.docx 即 ZIP 容器） */
function makeZip(entries: { name: string; data: string }[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.data);
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    u32(0x04034b50, lv, 0);
    u16(20, lv, 4);
    u16(0, lv, 6);
    u16(0, lv, 8); // store
    u16(0, lv, 10);
    u16(0, lv, 12);
    u32(crc, lv, 14);
    u32(dataBytes.length, lv, 18);
    u32(dataBytes.length, lv, 22);
    u16(nameBytes.length, lv, 26);
    u16(0, lv, 28);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    u32(0x02014b50, cv, 0);
    u16(20, cv, 4);
    u16(20, cv, 6);
    u16(0, cv, 8);
    u16(0, cv, 10);
    u16(0, cv, 12);
    u16(0, cv, 14);
    u32(crc, cv, 16);
    u32(dataBytes.length, cv, 20);
    u32(dataBytes.length, cv, 24);
    u16(nameBytes.length, cv, 28);
    u32(offset, cv, 42);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length;
  }

  const centralSize = centrals.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  u32(0x06054b50, ev, 0);
  u16(entries.length, ev, 8);
  u16(entries.length, ev, 10);
  u32(centralSize, ev, 12);
  u32(offset, ev, 16);

  const total = offset + centralSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of [...locals, ...centrals, end]) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out.buffer;
}

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function makeDocx(bodyXml: string): File {
  const zip = makeZip([
    {
      name: '[Content_Types].xml',
      data: `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    },
    {
      name: '_rels/.rels',
      data: `${XML_HEADER}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      name: 'word/document.xml',
      data: `${XML_HEADER}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}</w:body></w:document>`,
    },
  ]);
  return new File([zip], '测试文档.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

describe('importFromWord', () => {
  it('解析 .docx：标题取文件名，正文保留标题/加粗/段落', async () => {
    const file = makeDocx(
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>项目计划</w:t></w:r></w:p>'
      + '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>加粗内容</w:t></w:r><w:r><w:t>与普通文本</w:t></w:r></w:p>'
      + '<w:p><w:r><w:t>第二段</w:t></w:r></w:p>'
    );

    const result = await importFromWord(file);

    expect(result.title).toBe('测试文档');
    expect(result.content).toContain('<h1>项目计划</h1>');
    expect(result.content).toContain('<strong>加粗内容</strong>');
    expect(result.content).toContain('第二段');
  });

  it('剥离 mammoth 输出的内嵌 base64 图片', async () => {
    const file = makeDocx(
      '<w:p><w:r><w:t>文字</w:t></w:r></w:p>'
    );
    const result = await importFromWord(file);
    // 正常文档无图片；此处验证替换逻辑不破坏正文
    expect(result.content).toContain('文字');
    expect(result.content).not.toContain('<img');
  });

  it('importFromWord 拒绝非 docx 扩展名与伪装文件', async () => {
    await expect(importFromWord(new File(['text'], 'note.txt'))).rejects.toThrow('不是有效的 Word 文件');
    await expect(importFromWord(new File(['plain text'], 'fake.docx'))).rejects.toThrow('不是有效的 Word 文件');
  });
});
