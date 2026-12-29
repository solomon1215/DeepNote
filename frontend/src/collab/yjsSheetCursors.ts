import type * as Y from 'yjs';
import { IRenderManagerService, MAIN_VIEW_PORT_KEY } from '@univerjs/engine-render';
import { SheetScrollManagerService, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import { getSheetMaps, orderedIds } from './yjsSheet';

/**
 * Univer 电子表格的实时协同光标/选区（基于 Yjs awareness）。
 *
 * - 本地选区用稳定行列 ID 写入 awareness 的 sheetCursor 字段，不落库；
 * - 远端选区按 ID 反查本地行列下标，因此有人插入行列时对方光标会跟着单元格移动；
 * - 屏幕坐标由 Univer 骨架累积行高/列宽 + 当前滚动偏移换算，叠加为 DOM 覆盖层。
 */

export interface SheetCursorInfo {
  rowId: string;
  colId: string;
  endRowId?: string;
  endColId?: string;
  name: string;
  color: string;
}

interface AttachSheetCursorsProps {
  ydoc: Y.Doc;
  provider: any;
  univerAPI: any;
  overlay: HTMLElement;
  user: { userId: number; name: string; color: string };
}

function clampRange(
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  maxRow: number,
  maxCol: number,
) {
  const startRow = Math.max(0, Math.min(r1, maxRow - 1));
  const startColumn = Math.max(0, Math.min(c1, maxCol - 1));
  const endRow = Math.max(startRow, Math.min(r2, maxRow - 1));
  const endColumn = Math.max(startColumn, Math.min(c2, maxCol - 1));
  return { startRow, startColumn, endRow, endColumn };
}

export function attachUniverSheetCursors({
  ydoc,
  provider,
  univerAPI,
  overlay,
  user,
}: AttachSheetCursorsProps): () => void {
  const awareness = provider?.awareness;
  const { rows, cols } = getSheetMaps(ydoc);
  if (!awareness) return () => {};

  let rafId = 0;
  let disposed = false;

  const getTarget = () => {
    const workbook = univerAPI.getActiveWorkbook?.();
    const sheet = workbook?.getActiveSheet?.();
    if (!workbook || !sheet) return null;
    return { workbook, sheet, unitId: workbook.getId(), subUnitId: sheet.getSheetId() };
  };

  /** 从渲染单元获取骨架与滚动服务（两者注册在 render injector，不在 sheet injector） */
  const getRenderServices = () => {
    const target = getTarget();
    if (!target) return null;
    try {
      const renderManager = univerAPI._injector?.get?.(IRenderManagerService);
      const render = renderManager?.getRenderById?.(target.unitId);
      if (!render) return null;
      return {
        render,
        skeletonMgr: render.with?.(SheetSkeletonManagerService),
        scrollMgr: render.with?.(SheetScrollManagerService),
      };
    } catch {
      return null;
    }
  };

  const getViewport = () => {
    const services = getRenderServices();
    if (!services) return null;
    const skeleton = services.skeletonMgr?.getCurrentSkeleton?.();
    const scroll = services.scrollMgr?.getCurrentScrollState?.();
    const mainViewport = services.render?.scene?.getViewport?.(MAIN_VIEW_PORT_KEY);
    const canvas = services.render?.engine?.getCanvasElement?.();
    if (!skeleton?.rowHeightAccumulation || !skeleton?.columnWidthAccumulation || !mainViewport || !canvas) return null;
    const overlayRect = overlay.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    return {
      skeleton,
      scroll,
      mainViewport,
      canvasOffsetLeft: canvasRect.left - overlayRect.left,
      canvasOffsetTop: canvasRect.top - overlayRect.top,
    };
  };

  const render = () => {
    if (disposed) return;
    rafId = 0;
    const states = awareness.getStates() as Map<number, any>;
    const viewport = getViewport();
    overlay.replaceChildren();

    if (!viewport) return;
    const { skeleton, scroll, mainViewport, canvasOffsetLeft, canvasOffsetTop } = viewport;
    const rowAcc: number[] = skeleton.rowHeightAccumulation;
    const colAcc: number[] = skeleton.columnWidthAccumulation;
    const rowIds = orderedIds(rows);
    const colIds = orderedIds(cols);
    const rowIndex = new Map(rowIds.map((id, i) => [id, i]));
    const colIndex = new Map(colIds.map((id, i) => [id, i]));
    const startRow = scroll?.sheetViewStartRow ?? 0;
    const startColumn = scroll?.sheetViewStartColumn ?? 0;
    const viewportLeft = (startColumn > 0 ? (colAcc[startColumn - 1] ?? 0) : 0) + (scroll?.offsetX ?? 0);
    const viewportTop = (startRow > 0 ? (rowAcc[startRow - 1] ?? 0) : 0) + (scroll?.offsetY ?? 0);
    // 主 canvas 已排除工具栏与公式栏；viewMain 的 left/top 包含行头列头宽度
    const headerLeft = canvasOffsetLeft + (mainViewport.left ?? (skeleton.rowHeaderWidthAndMarginLeft ?? skeleton.rowHeaderWidth ?? 0));
    const headerTop = canvasOffsetTop + (mainViewport.top ?? (skeleton.columnHeaderHeightAndMarginTop ?? skeleton.columnHeaderHeight ?? 0));

    states.forEach((state, clientId) => {
      if (clientId === awareness.clientID) return;
      const cursor = state?.sheetCursor as SheetCursorInfo | undefined;
      if (!cursor?.rowId || !cursor?.colId) return;
      const r = rowIndex.get(cursor.rowId);
      const c = colIndex.get(cursor.colId);
      if (r === undefined || c === undefined) return;

      const er = cursor.endRowId ? rowIndex.get(cursor.endRowId) : r;
      const ec = cursor.endColId ? colIndex.get(cursor.endColId) : c;
      const range = clampRange(
        r,
        c,
        er ?? r,
        ec ?? c,
        rowIds.length,
        colIds.length,
      );

      const x0 = range.startColumn > 0 ? (colAcc[range.startColumn - 1] ?? 0) : 0;
      const x1 = colAcc[range.endColumn] ?? (x0 + 88);
      const y0 = range.startRow > 0 ? (rowAcc[range.startRow - 1] ?? 0) : 0;
      const y1 = rowAcc[range.endRow] ?? (y0 + 24);

      const left = headerLeft + x0 - viewportLeft;
      const top = headerTop + y0 - viewportTop;
      const width = Math.max(8, x1 - x0);
      const height = Math.max(8, y1 - y0);
      const color = cursor.color || state?.user?.color || '#1E3A5F';
      const name = cursor.name || state?.user?.name || '协作者';

      const box = document.createElement('div');
      box.className = 'sheet-remote-cursor';
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      box.style.borderColor = color;
      box.style.backgroundColor = `${color}14`;

      const label = document.createElement('div');
      label.className = 'sheet-remote-cursor__label';
      label.style.backgroundColor = color;
      label.textContent = name;
      box.appendChild(label);
      overlay.appendChild(box);
    });
  };

  const scheduleRender = () => {
    if (disposed || rafId) return;
    rafId = requestAnimationFrame(render);
  };

  /** 本地选区变化 -> 写入 awareness */
  const onCommandExecuted = (event: any) => {
    if (event.id !== 'sheet.operation.set-selections' || event.options?.fromCollab) return;
    const target = getTarget();
    if (!target) return;
    const params = event.params || {};
    if (params.unitId && params.unitId !== target.unitId) return;
    if (params.subUnitId && params.subUnitId !== target.subUnitId) return;

    const selection = params.selections?.[0];
    const range = selection?.range || selection;
    if (!range) return;
    const rowIds = orderedIds(rows);
    const colIds = orderedIds(cols);
    const local = clampRange(
      range.startRow ?? 0,
      range.startColumn ?? 0,
      range.endRow ?? range.startRow ?? 0,
      range.endColumn ?? range.startColumn ?? 0,
      rowIds.length,
      colIds.length,
    );
    const rowId = rowIds[local.startRow];
    const colId = colIds[local.startColumn];
    if (!rowId || !colId) return;

    awareness.setLocalStateField('sheetCursor', {
      rowId,
      colId,
      endRowId: rowIds[local.endRow],
      endColId: colIds[local.endColumn],
      name: user.name,
      color: user.color,
    } satisfies SheetCursorInfo);
  };

  const commandDisposable = univerAPI.addEvent(univerAPI.Event.CommandExecuted, onCommandExecuted);
  const onAwarenessChange = () => scheduleRender();
  awareness.on('change', onAwarenessChange);

  const observeRows = () => scheduleRender();
  const observeCols = () => scheduleRender();
  rows.observe(observeRows);
  cols.observe(observeCols);

  let scrollSub: { unsubscribe: () => void } | null = null;
  let skeletonSub: { unsubscribe: () => void } | null = null;
  try {
    const services = getRenderServices();
    if (services) {
      scrollSub = services.scrollMgr?.rawScrollInfo$?.subscribe?.(scheduleRender) ?? null;
      skeletonSub = services.skeletonMgr?.currentSkeleton$?.subscribe?.(scheduleRender) ?? null;
    }
  } catch {
    // 服务不可用时仍可在 awareness / 行列变化时重绘
  }

  window.addEventListener('resize', scheduleRender);
  scheduleRender();

  return () => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    commandDisposable?.dispose?.();
    awareness.off('change', onAwarenessChange);
    awareness.setLocalStateField('sheetCursor', null);
    rows.unobserve(observeRows);
    cols.unobserve(observeCols);
    scrollSub?.unsubscribe?.();
    skeletonSub?.unsubscribe?.();
    window.removeEventListener('resize', scheduleRender);
    overlay.replaceChildren();
  };
}
