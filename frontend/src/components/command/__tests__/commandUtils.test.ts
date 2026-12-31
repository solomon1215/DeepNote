import { describe, expect, it } from 'vitest';
import { matchCommand, stripHtml } from '../commandUtils';

describe('commandUtils', () => {
  it('stripHtml 去除标签与高亮标记', () => {
    expect(stripHtml('这是<mark>关键词</mark>高亮')).toBe('这是关键词高亮');
    expect(stripHtml('<p>hello <b>world</b></p>')).toBe('hello world');
    expect(stripHtml(undefined)).toBe('');
    expect(stripHtml('')).toBe('');
  });

  it('stripHtml 处理实体与多余空白', () => {
    expect(stripHtml('a&nbsp;b')).toBe('a b');
    expect(stripHtml('A &amp; B &lt;tag&gt;')).toBe('A & B <tag>');
    expect(stripHtml('  multi   space  ')).toBe('multi space');
  });

  it('matchCommand 大小写不敏感子串匹配', () => {
    expect(matchCommand('前往首页', '首页')).toBe(true);
    expect(matchCommand('Go to Home', 'home')).toBe(true);
    expect(matchCommand('新建富文本笔记', '富文本')).toBe(true);
    expect(matchCommand('前往首页', '不存在')).toBe(false);
  });

  it('matchCommand 空关键词全命中，多词需全部包含', () => {
    expect(matchCommand('Go to Home', '')).toBe(true);
    expect(matchCommand('Go to Home', '   ')).toBe(true);
    expect(matchCommand('Go to Home', 'go home')).toBe(true);
    expect(matchCommand('Go to Home', 'go missing')).toBe(false);
  });
});
