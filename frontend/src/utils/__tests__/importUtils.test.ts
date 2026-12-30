import { describe, expect, it } from 'vitest';
import { importFromHtml, importFromMarkdown } from '../importUtils';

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

  it('importFromHtml 从 h1 提取纯文本标题', async () => {
    const file = new File(['<h1>HTML <em>标题</em></h1><p>正文</p>'], 'note.html', { type: 'text/html' });

    const result = await importFromHtml(file);

    expect(result.title).toBe('HTML 标题');
    expect(result.content).toBe('<h1>HTML <em>标题</em></h1><p>正文</p>');
  });

  it('importFromHtml 无 h1 时返回 Untitled', async () => {
    const result = await importFromHtml(new File(['<p>没有标题</p>'], 'note.html', { type: 'text/html' }));
    expect(result.title).toBe('Untitled');
  });
});
