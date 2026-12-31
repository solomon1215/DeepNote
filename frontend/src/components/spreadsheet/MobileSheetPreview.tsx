import React, { useMemo, useState } from 'react';
import { DesktopOutlined } from '@ant-design/icons';
import { formatFormulaCell } from './formulaEval';
import i18n from '../../i18n';
import './MobileSheetPreview.css';

interface CellData {
  v?: any;
  f?: string;
}

interface SheetData {
  name: string;
  cellData?: Record<number, Record<number, CellData>>;
}

export interface MobileSheetPreviewProps {
  /** Univer workbook data（来自 createWorkbookDataFromYjs 或快照解析） */
  workbookData: any;
}

const colName = (index: number): string => {
  let n = index;
  let name = '';
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
};

const formatValue = (cell: CellData | undefined, resolve: (r: number, c: number) => CellData | undefined): string => {
  if (!cell) return '';
  // 公式单元格：优先算出结果显示（与桌面端 Univer 行为一致），求值失败回退公式原文/缓存值
  if (cell.f) {
    const computed = formatFormulaCell(cell, resolve);
    if (computed !== null) return computed;
    return cell.f.startsWith('=') ? cell.f : `=${cell.f}`;
  }
  const v = cell.v;
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return '';
  return String(v);
};

/**
 * 移动端表格只读预览：不加载 Univer（省约 5.5MB 与不适配的触控交互），
 * 直接把快照单元格渲染为轻量 HTML 表格，支持横滚与 sheet 切换。
 */
const MobileSheetPreview: React.FC<MobileSheetPreviewProps> = ({ workbookData }) => {
  const sheets: SheetData[] = useMemo(() => {
    const all = Object.values(workbookData?.sheets || {}) as SheetData[];
    return all.filter(Boolean);
  }, [workbookData]);

  const [active, setActive] = useState(0);
  const sheet = sheets[Math.min(active, Math.max(sheets.length - 1, 0))];

  // 公式求值用的单元格解析器（跟随当前激活的 sheet）
  const resolve = useMemo(
    () => (r: number, c: number) => sheet?.cellData?.[r]?.[c],
    [sheet]
  );

  const { rows, cols } = useMemo(() => {
    if (!sheet?.cellData) return { rows: 0, cols: 0 };
    let maxR = 0;
    let maxC = 0;
    Object.entries(sheet.cellData).forEach(([rStr, row]) => {
      const r = Number(rStr);
      if (Object.keys(row || {}).length > 0) maxR = Math.max(maxR, r);
      Object.keys(row || {}).forEach((cStr) => {
        maxC = Math.max(maxC, Number(cStr));
      });
    });
    // 至少给 10 行 6 列的空表格骨架
    return { rows: Math.max(maxR + 1, 10), cols: Math.max(maxC + 1, 6) };
  }, [sheet]);

  return (
    <div className="sheet-preview">
      <div className="sheet-preview-banner">
        <DesktopOutlined />
        <span>{i18n.t('editor.mobilePreviewTip')}</span>
      </div>
      {sheets.length > 1 && (
        <div className="sheet-preview-tabs">
          {sheets.map((s, i) => (
            <button
              key={i}
              className={`sheet-preview-tab ${i === active ? 'active' : ''}`}
              onClick={() => setActive(i)}
            >
              {s.name || `Sheet${i + 1}`}
            </button>
          ))}
        </div>
      )}
      <div className="sheet-preview-scroll">
        <table className="sheet-preview-table">
          <thead>
            <tr>
              <th className="corner" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c}>{colName(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th className="row-num">{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const text = formatValue(sheet?.cellData?.[r]?.[c], resolve);
                  return (
                    <td key={c} className={text.startsWith('=') ? 'formula' : ''}>
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default MobileSheetPreview;
