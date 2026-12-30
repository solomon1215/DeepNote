import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportAsHtml,
  exportAsMarkdown,
  exportAsPlainText,
  exportSpreadsheetAsCsv,
  exportSpreadsheetAsHtml,
  exportSpreadsheetAsMarkdown,
  exportSpreadsheetAsPlainText,
  exportSpreadsheetAsXlsx,
} from '../exportUtils';

const SHEET_SNAPSHOT = JSON.stringify({
  sheetOrder: ['sheet-001'],
  sheets: {
    'sheet-001': {
      id: 'sheet-001',
      name: '预算表',
      rowCount: 2,
      columnCount: 2,
      cellData: {
        0: { 0: { v: '名称' }, 1: { v: '金额' } },
        1: { 0: { v: '差旅' }, 1: { v: 100, f: '=SUM(A1:A2)' } },
      },
    },
  },
});

function lastDownloadedBlob(): Blob {
  const calls = vi.mocked(URL.createObjectURL).mock.calls;
  return calls[calls.length - 1][0] as Blob;
}

function downloadedAnchors(): HTMLAnchorElement[] {
  return vi.mocked(HTMLAnchorElement.prototype.click).mock.instances as HTMLAnchorElement[];
}

describe('exportUtils', () => {
  beforeEach(() => {
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(), writable: true });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), writable: true });
    }
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exportAsMarkdown 转换 HTML 并加上一级标题', async () => {
    exportAsMarkdown('我的笔记', '<h2>小节</h2><p><strong>加粗</strong>文本</p>');

    const anchors = downloadedAnchors();
    expect(anchors).toHaveLength(1);
    expect(document.querySelector('a[download="我的笔记.md"]')).toBeNull(); // 点击后已移除
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    const content = await lastDownloadedBlob().text();
    expect(content).toContain('# 我的笔记');
    expect(content).toContain('## 小节');
    expect(content).toContain('**加粗**文本');
    expect(anchors[0].download).toBe('我的笔记.md');
  });

  it('exportAsMarkdown 保留 GFM 表格结构与站内图片绝对地址', async () => {
    exportAsMarkdown(
      '表格笔记',
      '<p>前</p><table><thead><tr><th>名称</th><th>数量</th></tr></thead><tbody><tr><td>苹果</td><td>3</td></tr></tbody></table><p><img src="/api/files/images/a.png" alt="图"></p>',
    );

    const content = await lastDownloadedBlob().text();
    expect(content).toContain('| 名称 | 数量 |');
    expect(content).toContain('| --- | --- |');
    expect(content).toContain('| 苹果 | 3 |');
    const absoluteImage = new URL('/api/files/images/a.png', window.location.origin).href;
    expect(content).toContain(`![图](${absoluteImage})`);
  });

  it('sanitizeFilename 替换非法字符并限制长度', () => {
    exportAsMarkdown('a/b:c*d?e"f<g>h|i\\j', '<p>x</p>');
    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('a_b_c_d_e_f_g_h_i_j.md');

    exportAsMarkdown('标'.repeat(120), '<p>x</p>');
    const longAnchor = downloadedAnchors()[1];
    expect(longAnchor.download).toBe('标'.repeat(100) + '.md');
  });

  it('exportAsHtml 输出完整 HTML 文档并转义标题', async () => {
    exportAsHtml('测试<script>标题', '<p>正文内容</p>');

    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('测试_script_标题.html');
    const content = await lastDownloadedBlob().text();
    expect(content).toContain('<!DOCTYPE html>');
    expect(content).toContain('<title>测试&lt;script&gt;标题</title>');
    expect(content).toContain('<h1>测试&lt;script&gt;标题</h1>');
    expect(content).toContain('<p>正文内容</p>');
  });

  it('exportAsHtml 把站内图片地址转换为绝对地址', async () => {
    exportAsHtml('图', '<p><img src="/api/files/images/a.png" alt="图"></p>');
    const content = await lastDownloadedBlob().text();
    const absoluteImage = new URL('/api/files/images/a.png', window.location.origin).href;
    expect(content).toContain(`src="${absoluteImage}"`);
  });

  it('exportAsPlainText 保留段落、列表与表格换行', async () => {
    exportAsPlainText(
      '纯文本',
      '<h2>标题</h2><p>第一段</p><p>第二段</p><ul><li>A</li><li>B</li></ul><table><tr><th>名</th><th>数</th></tr><tr><td>苹果</td><td>3</td></tr></table>',
    );

    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('纯文本.txt');
    const content = await lastDownloadedBlob().text();
    expect(content).toBe('纯文本\n\n标题\n第一段\n第二段\n- A\n- B\n名\t数\n苹果\t3');
  });

  it('exportSpreadsheetAsMarkdown 输出真实单元格内容', async () => {
    exportSpreadsheetAsMarkdown('预算', SHEET_SNAPSHOT);

    const content = await lastDownloadedBlob().text();
    expect(downloadedAnchors()[0].download).toBe('预算.md');
    expect(content).toBe('# 预算\n\n| 名称 | 金额 |\n| --- | --- |\n| 差旅 | 100 |');
  });

  it('exportSpreadsheetAsHtml 输出带表格结构的 HTML 并转义内容', async () => {
    const snapshot = JSON.stringify({
      sheets: {
        s1: {
          name: '表格<1>',
          cellData: { 0: { 0: { v: '<名称>' }, 1: { v: '数量' } }, 1: { 0: { v: '苹果' }, 1: { v: 3 } } },
        },
      },
    });
    exportSpreadsheetAsHtml('销售表', snapshot);

    const content = await lastDownloadedBlob().text();
    expect(downloadedAnchors()[0].download).toBe('销售表.html');
    expect(content).toContain('<table>');
    expect(content).toContain('<th>&lt;名称&gt;</th>');
    expect(content).toContain('<td>苹果</td>');
    expect(content).toContain('<h2>表格&lt;1&gt;</h2>');
  });

  it('exportSpreadsheetAsPlainText 使用制表符分隔行列', async () => {
    exportSpreadsheetAsPlainText('预算', SHEET_SNAPSHOT);
    const content = await lastDownloadedBlob().text();
    expect(content).toBe('预算\n\n名称\t金额\n差旅\t100');
  });

  it('exportSpreadsheetAsCsv 正确转义逗号、引号、换行并带 BOM', async () => {
    const snapshot = JSON.stringify({
      sheets: {
        s1: {
          name: 'Sheet1',
          cellData: {
            0: { 0: { v: '名称' }, 1: { v: '备注' } },
            1: { 0: { v: '苹果,红' }, 1: { v: '他说"好"\n换行' } },
          },
        },
      },
    });
    exportSpreadsheetAsCsv('水果', snapshot);

    const blob = lastDownloadedBlob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blob.text()).toBe('名称,备注\r\n"苹果,红","他说""好""\n换行"');
  });

  it('exportSpreadsheetAsXlsx 生成可回读的 Excel 并保留公式', async () => {
    await exportSpreadsheetAsXlsx('预算', SHEET_SNAPSHOT);
    const XLSX = await import('xlsx');
    const blob = lastDownloadedBlob();
    const buffer = await blob.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });

    expect(workbook.SheetNames).toEqual(['预算表']);
    const sheet = workbook.Sheets['预算表'];
    expect(sheet['A1'].v).toBe('名称');
    expect(sheet['A2'].v).toBe('差旅');
    expect(sheet['B2'].v).toBe(100);
    expect(sheet['B2'].f).toBe('SUM(A1:A2)');
  });

  it('空表格/旧 HTML 内容导出不会抛错', async () => {
    exportSpreadsheetAsMarkdown('空表', '<p></p>');
    expect(await lastDownloadedBlob().text()).toBe('# 空表\n\n（空表格）');
    exportSpreadsheetAsCsv('空表', '');
    const emptyBlob = lastDownloadedBlob();
    expect(Array.from(new Uint8Array(await emptyBlob.arrayBuffer()))).toEqual([0xef, 0xbb, 0xbf]);
  });
});
