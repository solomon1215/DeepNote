import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAsMarkdown, exportAsPdf, exportSpreadsheetAsPdf, exportSpreadsheetAsXlsx } from '../exportUtils';

const { html2canvasMock, jsPdfCtor } = vi.hoisted(() => ({
  html2canvasMock: vi.fn(),
  jsPdfCtor: vi.fn(),
}));

vi.mock('html2canvas', () => ({ default: html2canvasMock }));
vi.mock('jspdf', () => ({ jsPDF: jsPdfCtor }));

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

const FORMULA_ONLY_SNAPSHOT = JSON.stringify({
  sheetOrder: ['sheet-001'],
  sheets: {
    'sheet-001': {
      id: 'sheet-001',
      name: '公式表',
      rowCount: 2,
      columnCount: 2,
      cellData: {
        0: { 0: { v: '名称' }, 1: { v: '合计' } },
        1: { 0: { v: '差旅' }, 1: { f: '=SUM(A1:A2)' } },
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

interface MockPdfInstance {
  options: { orientation?: string; unit?: string; format?: string };
  addPage: ReturnType<typeof vi.fn>;
  addImage: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
}

function lastPdf(): MockPdfInstance {
  const instances = jsPdfCtor.mock.instances as unknown as MockPdfInstance[];
  return instances[instances.length - 1];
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
    html2canvasMock.mockReset();
    jsPdfCtor.mockReset();
  });

  it('exportAsMarkdown 转换 HTML 并加上一级标题', async () => {
    exportAsMarkdown('我的笔记', '<h2>小节</h2><p><strong>加粗</strong>文本</p>');

    const anchors = downloadedAnchors();
    expect(anchors).toHaveLength(1);
    expect(document.querySelector('a[download="我的笔记.md"]')).toBeNull();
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

  it('exportAsMarkdown 保留行内与块级 KaTeX 公式', async () => {
    exportAsMarkdown(
      '公式笔记',
      '<p>质能方程 <span data-type="inline-math" data-latex="E=mc^2"></span>，积分如下</p>' +
        '<div data-type="block-math" data-latex="\\int_0^1 x^2 dx = \\frac{1}{3}"></div>' +
        '<p>结束</p>',
    );

    const content = await lastDownloadedBlob().text();
    expect(content).toContain('质能方程 $E=mc^2$，积分如下');
    expect(content).toContain('\n\n$$\\int_0^1 x^2 dx = \\frac{1}{3}$$\n\n');
    expect(content).toContain('结束');
  });

  it('exportAsMarkdown 空公式不输出空定界符', async () => {
    exportAsMarkdown('空公式', '<p>前<span data-type="inline-math" data-latex=""></span>后</p>');
    const content = await lastDownloadedBlob().text();
    expect(content).not.toContain('$$');
    expect(content).toContain('前后');
  });

  it('sanitizeFilename 替换非法字符并限制长度', () => {
    exportAsMarkdown('a/b:c*d?e"f<g>h|i\\j', '<p>x</p>');
    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('a_b_c_d_e_f_g_h_i_j.md');

    exportAsMarkdown('标'.repeat(120), '<p>x</p>');
    const longAnchor = downloadedAnchors()[1];
    expect(longAnchor.download).toBe('标'.repeat(100) + '.md');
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

  it('exportSpreadsheetAsXlsx 公式无计算值时不再以公式文本充当数据', async () => {
    await exportSpreadsheetAsXlsx('公式', FORMULA_ONLY_SNAPSHOT);
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(new Uint8Array(await lastDownloadedBlob().arrayBuffer()), { type: 'array' });
    const sheet = workbook.Sheets['公式表'];

    expect(sheet['B2'].f).toBe('SUM(A1:A2)');
    expect(sheet['B2'].v).toBe(0);
  });

  it('exportSpreadsheetAsXlsx 通过 resolver 回填公式计算值', async () => {
    await exportSpreadsheetAsXlsx('公式', FORMULA_ONLY_SNAPSHOT, () => 42);
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(new Uint8Array(await lastDownloadedBlob().arrayBuffer()), { type: 'array' });
    const sheet = workbook.Sheets['公式表'];

    expect(sheet['B2'].v).toBe(42);
    expect(sheet['B2'].f).toBe('SUM(A1:A2)');
  });

  describe('PDF 导出', () => {
    let capturedHtml = '';
    const fakeCanvas = { width: 1000, height: 1500 } as HTMLCanvasElement;
    let originalImageComplete: PropertyDescriptor | undefined;

    beforeEach(() => {
      capturedHtml = '';
      originalImageComplete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
      Object.defineProperty(HTMLImageElement.prototype, 'complete', {
        configurable: true,
        get: () => true,
      });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        fillStyle: '',
        fillRect: vi.fn(),
        drawImage: vi.fn(),
      } as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA');
      html2canvasMock.mockImplementation(async (element: HTMLElement) => {
        capturedHtml = element.innerHTML;
        return fakeCanvas;
      });
      const fakePdf = function (this: MockPdfInstance, options: MockPdfInstance['options']) {
        this.options = options;
        this.addPage = vi.fn();
        this.addImage = vi.fn();
        this.save = vi.fn();
      };
      jsPdfCtor.mockImplementation(fakePdf as unknown as (...args: unknown[]) => unknown);
    });

    afterEach(() => {
      if (originalImageComplete) {
        Object.defineProperty(HTMLImageElement.prototype, 'complete', originalImageComplete);
      } else {
        delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).complete;
      }
    });

    it('富文本导出 PDF：纵向、标题转义、站内图片绝对地址、长内容分页', async () => {
      await exportAsPdf('测试<script>标题', '<p>正文内容</p><p><img src="/api/files/images/a.png" alt="图"></p>');

      const pdf = lastPdf();
      expect(pdf.options.orientation).toBe('portrait');
      expect(capturedHtml).toContain('测试&lt;script&gt;标题');
      expect(capturedHtml).toContain('<p>正文内容</p>');
      const absoluteImage = new URL('/api/files/images/a.png', window.location.origin).href;
      expect(capturedHtml).toContain(`src="${absoluteImage}"`);
      expect(pdf.addImage).toHaveBeenCalledTimes(2);
      expect(pdf.addPage).toHaveBeenCalledTimes(1);
      expect(pdf.save).toHaveBeenCalledWith('测试_script_标题.pdf');
      expect(document.body.querySelector('.deepnote-pdf-root')).toBeNull();
    });

    it('富文本导出 PDF：行内与块级公式渲染为 KaTeX DOM', async () => {
      await exportAsPdf(
        '公式笔记',
        '<p>质能方程 <span data-type="inline-math" data-latex="E=mc^2"></span></p>' +
          '<div data-type="block-math" data-latex="\\frac{1}{2}"></div>' +
          '<div data-type="inline-math" data-latex=""></div>',
      );

      expect(capturedHtml).toContain('class="katex"');
      expect(capturedHtml).toContain('katex-html');
      expect(capturedHtml).toContain('pdf-math-block');
      expect(capturedHtml).not.toContain('data-latex="E=mc^2"></span>');
      expect(lastPdf().save).toHaveBeenCalledWith('公式笔记.pdf');
    });

    it('富文本导出 PDF：非法 LaTeX 错误语法不中断导出', async () => {
      await exportAsPdf('非法公式', '<div data-type="block-math" data-latex="\\frac{1}"></div>');

      expect(capturedHtml).toContain('katex-error');
      expect(lastPdf().save).toHaveBeenCalledWith('非法公式.pdf');
    });

    it('表格导出 PDF：横向、包含真实单元格、单表不重复显示工作表名', async () => {
      html2canvasMock.mockImplementation(async (element: HTMLElement) => {
        capturedHtml = element.innerHTML;
        return { width: 1000, height: 500 } as HTMLCanvasElement;
      });

      await exportSpreadsheetAsPdf('预算', SHEET_SNAPSHOT);

      expect(capturedHtml).toContain('<th>名称</th>');
      expect(capturedHtml).toContain('<td>差旅</td>');
      expect(capturedHtml).toContain('<td>100</td>');
      expect(capturedHtml).not.toContain('预算表</h2>');
      const pdf = lastPdf();
      expect(pdf.options.orientation).toBe('landscape');
      expect(pdf.addImage).toHaveBeenCalledTimes(1);
      expect(pdf.save).toHaveBeenCalledWith('预算.pdf');
      expect(document.body.querySelector('.deepnote-pdf-root')).toBeNull();
    });

    it('表格导出 PDF：公式单元格用 resolver 计算值显示而不是公式', async () => {
      await exportSpreadsheetAsPdf('预算', FORMULA_ONLY_SNAPSHOT, () => 42);

      expect(capturedHtml).toContain('<td>42</td>');
      expect(capturedHtml).not.toContain('=SUM');
    });

    it('空表格导出 PDF 不抛错并显示空表格提示', async () => {
      await exportSpreadsheetAsPdf('空表', '');
      expect(capturedHtml).toContain('（空表格）');
      expect(lastPdf().save).toHaveBeenCalledWith('空表.pdf');
    });

    it('渲染失败时抛错并清理临时容器', async () => {
      html2canvasMock.mockRejectedValue(new Error('boom'));
      await expect(exportAsPdf('失败', '<p>x</p>')).rejects.toThrow('boom');
      expect(document.body.querySelector('.deepnote-pdf-root')).toBeNull();
    });
  });
});
