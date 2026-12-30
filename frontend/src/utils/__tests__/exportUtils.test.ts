import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportAsHtml, exportAsMarkdown, exportAsPlainText } from '../exportUtils';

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

  it('sanitizeFilename 替换非法字符并限制长度', () => {
    exportAsMarkdown('a/b:c*d?e"f<g>h|i\\j', '<p>x</p>');
    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('a_b_c_d_e_f_g_h_i_j.md');

    exportAsMarkdown('标'.repeat(120), '<p>x</p>');
    const longAnchor = downloadedAnchors()[1];
    expect(longAnchor.download).toBe('标'.repeat(100) + '.md');
  });

  it('exportAsHtml 输出完整 HTML 文档', async () => {
    exportAsHtml('测试标题', '<p>正文内容</p>');

    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('测试标题.html');
    const content = await lastDownloadedBlob().text();
    expect(content).toContain('<!DOCTYPE html>');
    expect(content).toContain('<title>测试标题</title>');
    expect(content).toContain('<h1>测试标题</h1>');
    expect(content).toContain('<p>正文内容</p>');
  });

  it('exportAsPlainText 去除 HTML 标签', async () => {
    exportAsPlainText('纯文本', '<p>第一段</p><p>第二段</p>');

    const anchor = downloadedAnchors()[0];
    expect(anchor.download).toBe('纯文本.txt');
    const content = await lastDownloadedBlob().text();
    expect(content).toBe('纯文本\n\n第一段第二段');
  });
});
