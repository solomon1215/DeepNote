/**
 * 移动端表格预览用的轻量公式求值器。
 * 移动端不加载 Univer（其内部公式引擎体积大且交互不适配触屏），
 * 这里只解析常见的算术运算与聚合函数，把公式算成结果显示。
 * 不支持或求值失败时返回 null，调用方回退为显示公式原文。
 */

const MAX_ITER = 1000;

interface CellLike {
  v?: any;
  f?: string;
}

export type CellResolver = (row: number, col: number) => CellLike | undefined;

/** 列标字母 -> 序号（A=0, Z=25, AA=26 ...） */
export function colIndex(name: string): number {
  let n = 0;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (c < 65 || c > 90) return -1;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

type Token =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'ref'; row: number; col: number }
  | { t: 'range'; r1: number; c1: number; r2: number; c2: number }
  | { t: 'func'; v: string }
  | { t: 'op'; v: string };

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t') {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^[0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?/.exec(input.slice(i));
      if (!m) return null;
      tokens.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (ch === '"') {
      const end = input.indexOf('"', i + 1);
      if (end === -1) return null;
      tokens.push({ t: 'str', v: input.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      if (ch === '$') {
        i++; // 绝对引用的 $ 直接跳过，如 $A$1
        continue;
      }
      // 先试单元格引用：1-3 位字母 + 数字，且其后不再是字母/数字/下划线/左括号
      // （前瞻排除函数名如 LOG10 被误判为引用）
      const refM = /^([A-Za-z]{1,3})\$?([0-9]+)(?![A-Za-z0-9_(])/.exec(input.slice(i));
      if (refM) {
        const col = colIndex(refM[1].toUpperCase());
        const row = Number(refM[2]) - 1;
        if (col < 0 || row < 0) return null;
        i += refM[0].length;
        if (input[i] === ':' && /[A-Za-z$]/.test(input[i + 1] || '')) {
          let j = i + 1;
          if (input[j] === '$') j++;
          const m3 = /^([A-Za-z]{1,3})([0-9]+)(?![A-Za-z0-9_])/.exec(input.slice(j));
          if (!m3) return null;
          const col2 = colIndex(m3[1].toUpperCase());
          const row2 = Number(m3[2]) - 1;
          if (col2 < 0 || row2 < 0) return null;
          i = j + m3[0].length;
          tokens.push({ t: 'range', r1: row, c1: col, r2: row2, c2: col2 });
        } else {
          tokens.push({ t: 'ref', row, col });
        }
        continue;
      }
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(input.slice(i))!;
      const word = m[0].toUpperCase();
      i += m[0].length;
      if (input[i] === '(') {
        tokens.push({ t: 'func', v: word });
      } else if (word === 'TRUE') {
        tokens.push({ t: 'num', v: 1 });
      } else if (word === 'FALSE') {
        tokens.push({ t: 'num', v: 0 });
      } else {
        return null;
      }
      continue;
    }
    if ('+-*/^(),%'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    if (ch === '<' || ch === '>' || ch === '=') {
      const two = input.slice(i, i + 2);
      if (['<=', '>=', '<>'].includes(two)) {
        tokens.push({ t: 'op', v: two });
        i += 2;
      } else if (ch === '=') {
        tokens.push({ t: 'op', v: '=' });
        i++;
      } else {
        tokens.push({ t: 'op', v: ch });
        i++;
      }
      continue;
    }
    return null;
  }
  return tokens;
}

const AGGREGATE = new Set(['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT']);

class Parser {
  private pos = 0;
  private iter = 0;
  private tokens: Token[];
  private resolve: CellResolver;
  private visiting: Set<string>;

  constructor(tokens: Token[], resolve: CellResolver, visiting: Set<string>) {
    this.tokens = tokens;
    this.resolve = resolve;
    this.visiting = visiting;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }
  private next(): Token | undefined {
    return this.tokens[this.pos++];
  }

  parse(): number | string | null {
    const v = this.parseCompare();
    if (v === null || this.pos !== this.tokens.length) return null;
    return v;
  }

  private binaryLevel(level: 'cmp' | 'add' | 'mul' | 'pow'): number | string | null {
    if (this.iter++ > MAX_ITER) return null;
    let left: number | string | null;
    if (level === 'cmp') {
      left = this.binaryLevel('add');
      while (left !== null) {
        const op = this.peek();
        if (op?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(op.v)) {
          this.next();
          const right = this.binaryLevel('add');
          if (right === null) return null;
          const l = typeof left === 'number' ? left : String(left);
          const r = typeof right === 'number' ? right : String(right);
          const cmp =
            l === r ? 0 : typeof l === 'number' && typeof r === 'number' ? l - r : String(l) < String(r) ? -1 : 1;
          const ok =
            op.v === '=' ? cmp === 0 : op.v === '<>' ? cmp !== 0 : op.v === '<' ? cmp < 0 : op.v === '>' ? cmp > 0 : op.v === '<=' ? cmp <= 0 : cmp >= 0;
          left = ok ? 1 : 0;
        } else break;
      }
      return left;
    }
    if (level === 'add') {
      left = this.binaryLevel('mul');
      while (left !== null) {
        const op = this.peek();
        if (op?.t === 'op' && (op.v === '+' || op.v === '-')) {
          this.next();
          const right = this.binaryLevel('mul');
          if (right === null || typeof left !== 'number' || typeof right !== 'number') return null;
          left = op.v === '+' ? left + right : left - right;
        } else break;
      }
      return left;
    }
    if (level === 'mul') {
      left = this.binaryLevel('pow');
      while (left !== null) {
        const op = this.peek();
        if (op?.t === 'op' && (op.v === '*' || op.v === '/')) {
          this.next();
          const right = this.binaryLevel('pow');
          if (right === null || typeof left !== 'number' || typeof right !== 'number') return null;
          if (op.v === '/' && right === 0) return null;
          left = op.v === '*' ? left * right : left / right;
        } else break;
      }
      return left;
    }
    // pow（右结合）
    left = this.parseUnary();
    if (left === null) return null;
    const op = this.peek();
    if (op?.t === 'op' && op.v === '^') {
      this.next();
      const right = this.binaryLevel('pow');
      if (right === null || typeof left !== 'number' || typeof right !== 'number') return null;
      return Math.pow(left, right);
    }
    return left;
  }

  private parseCompare(): number | string | null {
    return this.binaryLevel('cmp');
  }

  private parseUnary(): number | string | null {
    if (this.iter++ > MAX_ITER) return null;
    const op = this.peek();
    if (op?.t === 'op' && (op.v === '-' || op.v === '+')) {
      this.next();
      const v = this.parseUnary();
      if (v === null || typeof v !== 'number') return null;
      return op.v === '-' ? -v : v;
    }
    return this.parseAtom();
  }

  private parseAtom(): number | string | null {
    if (this.iter++ > MAX_ITER) return null;
    const token = this.next();
    if (!token) return null;
    if (token.t === 'num' || token.t === 'str') return token.v;
    if (token.t === 'ref') return this.cellValue(token.row, token.col);
    if (token.t === 'range') return null; // 裸区域只允许作为聚合函数参数出现
    if (token.t === 'op' && token.v === '(') {
      const v = this.parseCompare();
      const close = this.next();
      if (v === null || close?.t !== 'op' || close.v !== ')') return null;
      return v;
    }
    if (token.t === 'func') {
      const open = this.next();
      if (open?.t !== 'op' || open.v !== '(') return null;
      const args: (number | string | number[] | string[])[] = [];
      if (this.peek()?.t === 'op' && (this.peek() as any).v === ')') {
        this.next();
      } else {
        for (;;) {
          const maybeRange = this.peek();
          let arg: number | string | number[] | string[] | null;
          if (maybeRange?.t === 'range') {
            this.next();
            arg = this.rangeValue(maybeRange);
          } else {
            arg = this.parseCompare();
          }
          if (arg === null) return null;
          args.push(arg);
          const sep = this.next();
          if (sep?.t === 'op' && sep.v === ',') continue;
          if (sep?.t === 'op' && sep.v === ')') break;
          return null;
        }
      }
      return this.callFunction(token.v, args);
    }
    return null;
  }

  private cellValue(row: number, col: number): number | string | null {
    if (this.iter++ > MAX_ITER) return null;
    const key = `${row}:${col}`;
    if (this.visiting.has(key)) return null; // 循环引用
    const cell = this.resolve(row, col);
    if (!cell) return 0;
    if (cell.f) {
      this.visiting.add(key);
      const v = evaluateFormula(cell.f, this.resolve, this.visiting);
      this.visiting.delete(key);
      return v;
    }
    const v = cell.v;
    if (v === undefined || v === null || typeof v === 'object') return 0;
    if (typeof v === 'number') return v;
    const n = Number(v);
    return v === '' ? '' : Number.isNaN(n) ? String(v) : n;
  }

  private rangeValue(range: { r1: number; c1: number; r2: number; c2: number }): number[] | string[] | null {
    const r1 = Math.min(range.r1, range.r2);
    const r2 = Math.max(range.r1, range.r2);
    const c1 = Math.min(range.c1, range.c2);
    const c2 = Math.max(range.c1, range.c2);
    if ((r2 - r1 + 1) * (c2 - c1 + 1) > 10000) return null;
    const nums: number[] = [];
    const strs: string[] = [];
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const v = this.cellValue(r, c);
        if (v === null) return null;
        if (typeof v === 'number') nums.push(v);
        else if (v !== '') strs.push(v);
      }
    }
    return nums.length > 0 || strs.length === 0 ? nums : strs;
  }

  private callFunction(name: string, args: (number | string | number[] | string[])[]): number | string | null {
    const flat: (number | string)[] = [];
    for (const a of args) {
      if (Array.isArray(a)) flat.push(...a);
      else flat.push(a);
    }
    if (AGGREGATE.has(name)) {
      const nums = flat.filter((x): x is number => typeof x === 'number');
      if (name === 'COUNT') return nums.length;
      if (nums.length === 0) return null;
      if (name === 'SUM') return nums.reduce((s, x) => s + x, 0);
      if (name === 'AVERAGE') return nums.reduce((s, x) => s + x, 0) / nums.length;
      if (name === 'MIN') return Math.min(...nums);
      return Math.max(...nums);
    }
    if (name === 'ROUND') {
      if (typeof args[0] !== 'number') return null;
      const digits = typeof args[1] === 'number' ? args[1] : 0;
      const p = Math.pow(10, digits);
      return Math.round(args[0] * p) / p;
    }
    if (name === 'ABS') return typeof args[0] === 'number' ? Math.abs(args[0]) : null;
    if (name === 'SQRT') return typeof args[0] === 'number' && args[0] >= 0 ? Math.sqrt(args[0]) : null;
    if (name === 'POWER') return typeof args[0] === 'number' && typeof args[1] === 'number' ? Math.pow(args[0], args[1]) : null;
    if (name === 'CONCATENATE' || name === 'CONCAT') return flat.map(String).join('');
    if (name === 'IF') {
      if (typeof args[0] !== 'number') return null;
      const idx = args[0] !== 0 ? 1 : 2;
      const v = args[idx];
      return v === undefined ? 0 : (v as number | string);
    }
    return null;
  }
}

/** 求值公式（带或不带 '=' 前缀）；失败返回 null。visiting 用于循环引用检测。 */
export function evaluateFormula(
  formula: string,
  resolve: CellResolver = () => undefined,
  visiting: Set<string> = new Set()
): number | string | null {
  const body = formula.startsWith('=') ? formula.slice(1) : formula;
  const tokens = tokenize(body);
  if (!tokens || tokens.length === 0) return null;
  try {
    return new Parser(tokens, resolve, visiting).parse();
  } catch {
    return null;
  }
}

/** 把公式单元格解析为显示文本：优先算出结果，失败回退公式原文，再回退缓存值 v。 */
export function formatFormulaCell(
  cell: CellLike,
  resolve: CellResolver
): string | null {
  const result = evaluateFormula(cell.f || '', resolve);
  if (result !== null) {
    if (typeof result === 'number') {
      // 浮点误差收敛，如 0.1+0.2 → 0.3
      const rounded = Math.round(result * 1e10) / 1e10;
      return String(rounded);
    }
    return result;
  }
  const v = cell.v;
  if (v !== undefined && v !== null && typeof v !== 'object') return String(v);
  const f = cell.f || '';
  return f.startsWith('=') ? f : `=${f}`;
}
