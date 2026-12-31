import { describe, expect, it } from 'vitest';
import { colIndex, evaluateFormula, formatFormulaCell } from '../formulaEval';

const makeGrid = (rows: Record<number, Record<number, any>>) => (r: number, c: number) => rows[r]?.[c];

describe('colIndex', () => {
  it('列标字母转序号', () => {
    expect(colIndex('A')).toBe(0);
    expect(colIndex('Z')).toBe(25);
    expect(colIndex('AA')).toBe(26);
    expect(colIndex('BD')).toBe(55);
  });
});

describe('evaluateFormula 基础运算', () => {
  it('四则运算与括号', () => {
    expect(evaluateFormula('=1+2*3')).toBe(7);
    expect(evaluateFormula('=(1+2)*3')).toBe(9);
    expect(evaluateFormula('=10/4')).toBe(2.5);
    expect(evaluateFormula('=2^10')).toBe(1024);
    expect(evaluateFormula('=-5+3')).toBe(-2);
  });
  it('除以零与非法输入返回 null', () => {
    expect(evaluateFormula('=1/0')).toBeNull();
    expect(evaluateFormula('=1+')).toBeNull();
    expect(evaluateFormula('=FOO(1)')).toBeNull();
    expect(evaluateFormula('')).toBeNull();
  });
});

describe('evaluateFormula 单元格引用与聚合函数', () => {
  const grid = makeGrid({
    0: { 0: { v: 1200 }, 1: { v: 1850 } },
    1: { 0: { v: '文本' }, 1: { v: 100 } },
  });

  it('SUM 区域求和', () => {
    expect(evaluateFormula('=SUM(A1:B1)', grid)).toBe(3050);
  });
  it('单格引用与混合运算', () => {
    expect(evaluateFormula('=A1+B2', grid)).toBe(1300);
    expect(evaluateFormula('=A1*2-B2/10', grid)).toBe(2390);
  });
  it('AVERAGE/MIN/MAX/COUNT', () => {
    expect(evaluateFormula('=AVERAGE(A1:B1)', grid)).toBe(1525);
    expect(evaluateFormula('=MIN(A1:B1)', grid)).toBe(1200);
    expect(evaluateFormula('=MAX(A1:B1)', grid)).toBe(1850);
    expect(evaluateFormula('=COUNT(A1:B2)', grid)).toBe(3);
  });
  it('文本单元格在算术中返回 null', () => {
    expect(evaluateFormula('=A2+1', grid)).toBeNull();
  });
  it('绝对引用', () => {
    expect(evaluateFormula('=$A$1+$B$1', grid)).toBe(3050);
  });
});

describe('evaluateFormula 嵌套公式与循环引用', () => {
  it('引用另一个公式单元格', () => {
    const grid = makeGrid({
      0: { 0: { v: 1 }, 1: { v: 2 } },
      1: { 0: { f: '=A1+B1' } },
    });
    expect(evaluateFormula('=A2*10', grid)).toBe(30);
  });
  it('循环引用返回 null', () => {
    const grid = makeGrid({
      0: { 0: { f: '=A2' } },
      1: { 0: { f: '=A1' } },
    });
    expect(evaluateFormula('=A1', grid)).toBeNull();
  });
});

describe('evaluateFormula 常用标量函数', () => {
  it('ROUND/ABS/SQRT/POWER', () => {
    expect(evaluateFormula('=ROUND(3.14159, 2)')).toBe(3.14);
    expect(evaluateFormula('=ABS(-8)')).toBe(8);
    expect(evaluateFormula('=SQRT(9)')).toBe(3);
    expect(evaluateFormula('=POWER(2, 8)')).toBe(256);
  });
  it('IF 与比较', () => {
    expect(evaluateFormula('=IF(1>2, 1, 99)')).toBe(99);
    expect(evaluateFormula('=IF(A1=1, "对", "错")', makeGrid({ 0: { 0: { v: 1 } } }))).toBe('对');
  });
});

describe('formatFormulaCell', () => {
  it('公式优先显示计算结果并收敛浮点误差', () => {
    const grid = makeGrid({ 0: { 0: { v: 0.1 }, 1: { v: 0.2 } } });
    expect(formatFormulaCell({ f: '=A1+B1' }, grid)).toBe('0.3');
  });
  it('求值失败回退缓存值 v，再回退公式原文', () => {
    const grid = makeGrid({});
    expect(formatFormulaCell({ f: '=VLOOKUP(A1, B:C, 2)', v: 42 }, grid)).toBe('42');
    expect(formatFormulaCell({ f: '=VLOOKUP(A1, B:C, 2)' }, grid)).toBe('=VLOOKUP(A1, B:C, 2)');
  });
});
