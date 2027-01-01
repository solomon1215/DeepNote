import { describe, it, expect } from 'vitest';
import { generateJSON } from '@tiptap/html';
import { createBaseExtensions } from '../yjsHtml';

/** 数学公式扩展已进入共享 schema，HTML 快照解析可往返 */
describe('math extension in shared schema', () => {
  it('createBaseExtensions 包含 Mathematics 扩展', () => {
    const exts = createBaseExtensions();
    const names = exts.map((e) => e.name);
    expect(names).toContain('Mathematics');
  });

  it('解析行内公式 HTML（data-latex 往返）', () => {
    const json = generateJSON(
      '<p>质能方程 <span data-type="inline-math" data-latex="E=mc^2"></span> 由此可得</p>',
      createBaseExtensions(),
    );
    const para = json.content?.[0];
    expect(para?.type).toBe('paragraph');
    const math = para?.content?.find((n: any) => n.type === 'inlineMath');
    expect(math?.attrs?.latex).toBe('E=mc^2');
  });

  it('解析块级公式 HTML', () => {
    const json = generateJSON(
      '<div data-type="block-math" data-latex="\\int_0^1 x^2 dx = \\frac{1}{3}"></div>',
      createBaseExtensions(),
    );
    const block = json.content?.find((n: any) => n.type === 'blockMath');
    expect(block?.attrs?.latex).toBe('\\int_0^1 x^2 dx = \\frac{1}{3}');
  });

  it('collaborative 模式同样包含公式扩展（Yjs schema 一致）', () => {
    const exts = createBaseExtensions(true);
    expect(exts.map((e) => e.name)).toContain('Mathematics');
  });
});
