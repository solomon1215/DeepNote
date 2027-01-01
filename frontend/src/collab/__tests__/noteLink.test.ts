import { describe, expect, it } from 'vitest';
import {
  buildInsertNoteLinkContent,
  detectNoteLinkSuggestion,
  matchLinkCandidate,
} from '../noteLink';

const mkState = (textBefore: string, parentName = 'paragraph', empty = true) => ({
  selection: {
    empty,
    $from: {
      pos: textBefore.length + 1,
      parentOffset: textBefore.length,
      parent: {
        type: { name: parentName },
        textBetween: () => textBefore,
      },
    },
  },
});

describe('detectNoteLinkSuggestion', () => {
  it('[[ 触发，query 为空，range 覆盖 [[', () => {
    const s = detectNoteLinkSuggestion(mkState('abc[[') as never);
    expect(s?.query).toBe('');
    expect(s?.range.from).toBe(4);
    expect(s?.range.to).toBe(6);
  });

  it('[[Hel 捕获已输入的 query', () => {
    const s = detectNoteLinkSuggestion(mkState('[[Hello') as never);
    expect(s?.query).toBe('Hello');
  });

  it('普通文本不触发', () => {
    expect(detectNoteLinkSuggestion(mkState('hello world') as never)).toBeNull();
    expect(detectNoteLinkSuggestion(mkState('') as never)).toBeNull();
  });

  it('已闭合的 [[a]] 不再触发', () => {
    expect(detectNoteLinkSuggestion(mkState('[[a]]') as never)).toBeNull();
  });

  it('codeBlock 内不触发', () => {
    expect(detectNoteLinkSuggestion(mkState('[[a', 'codeBlock') as never)).toBeNull();
  });

  it('非空选区不触发', () => {
    expect(detectNoteLinkSuggestion(mkState('[[a', 'paragraph', false) as never)).toBeNull();
  });

  it('超长 query 不触发（上限 30 字符）', () => {
    expect(detectNoteLinkSuggestion(mkState('[[a'.repeat(0) + '[[' + 'x'.repeat(31)) as never)).toBeNull();
    expect(detectNoteLinkSuggestion(mkState('[[' + 'x'.repeat(30)) as never)?.query).toBe('x'.repeat(30));
  });
});

describe('buildInsertNoteLinkContent', () => {
  it('返回 noteLink 节点 + 补空格', () => {
    const content = buildInsertNoteLinkContent(42, '目标笔记');
    expect(content).toEqual([
      { type: 'noteLink', attrs: { noteId: 42, label: '目标笔记' } },
      { type: 'text', text: ' ' },
    ]);
  });
});

describe('matchLinkCandidate', () => {
  it('空 query 全命中', () => {
    expect(matchLinkCandidate('任意', '')).toBe(true);
  });

  it('大小写不敏感子串', () => {
    expect(matchLinkCandidate('Project Plan', 'plan')).toBe(true);
    expect(matchLinkCandidate('项目计划', '计划')).toBe(true);
    expect(matchLinkCandidate('项目计划', '不存在')).toBe(false);
  });
});
