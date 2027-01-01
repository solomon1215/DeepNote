import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from 'yjs';
import { htmlToPlainText, sheetJsonToPlainText } from '../src/plainText.js';
import { serializeDocToHtml } from '../src/htmlSnapshot.js';

test('htmlToPlainText 去除标签与实体但保留行内连续字序', () => {
  const text = htmlToPlainText('<p>量<b>子计</b>算&nbsp;入门</p><p>a &lt; b &amp; c</p>');
  assert.equal(text, '量子计算 入门 a < b & c');
});

test('sheetJsonToPlainText 提取单元格值与公式而不含 JSON 键名', () => {
  const json = JSON.stringify({
    sheets: {
      'sheet-001': {
        name: '预算表',
        cellData: { 0: { 1: { v: '差旅预算' }, 2: { v: 50, f: '=A1*2' } } },
      },
    },
  });
  const text = sheetJsonToPlainText(json);
  assert.ok(text.includes('差旅预算'));
  assert.ok(text.includes('=A1*2'));
  assert.ok(!text.includes('cellData'));
  assert.ok(!text.includes('sheet-001'));
  assert.equal(sheetJsonToPlainText('{bad json'), '');
});

test('htmlToPlainText 可直接作用于协同序列化产物', () => {
  const doc = new Y.Doc();
  const frag = doc.getXmlFragment('default');
  doc.transact(() => {
    const p = new Y.XmlElement('p');
    p.insert(0, [new Y.XmlText('深港澳协同笔记')]);
    frag.insert(0, [p]);
  });
  const html = serializeDocToHtml(doc, 'default');
  assert.ok(html.includes('深港澳协同笔记'));
  assert.equal(htmlToPlainText(html), '深港澳协同笔记');
});

test('数学公式节点序列化保留 data-latex 供前端 KaTeX 渲染', () => {
  const doc = new Y.Doc();
  const frag = doc.getXmlFragment('default');
  doc.transact(() => {
    const p = new Y.XmlElement('paragraph');
    const inline = new Y.XmlElement('inlineMath');
    inline.setAttribute('latex', 'E=mc^2');
    p.insert(0, [new Y.XmlText('质能方程 '), inline]);
    const block = new Y.XmlElement('blockMath');
    block.setAttribute('latex', '\\int_0^1 x^2 dx');
    frag.insert(0, [p, block]);
  });
  const html = serializeDocToHtml(doc, 'default');
  assert.ok(html.includes('<span data-type="inline-math" data-latex="E=mc^2"></span>'));
  assert.ok(html.includes('<div data-type="block-math" data-latex="\\int_0^1 x^2 dx"></div>'));
});
