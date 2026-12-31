/**
 * 重页面 chunk 预加载工具。
 *
 * 表格编辑器（Univer）约 5.5MB（gzip 1.5MB），由 NoteEditorPage 懒加载；
 * 首页空闲时预热 + 悬停表格笔记卡片时立即预取，可让打开表格几乎无等待。
 */

export type PrefetchLoader = () => Promise<unknown>;

/** 创建"只触发一次"的预取函数；失败后允许重试。 */
export function createPrefetch(loader: PrefetchLoader): () => void {
  let done = false;
  let inFlight = false;
  return () => {
    if (done || inFlight) return;
    inFlight = true;
    loader()
      .then(() => {
        done = true;
      })
      .catch(() => {
        inFlight = false;
      });
  };
}

/** 在浏览器空闲时执行回调（requestIdleCallback 不可用时退化为 setTimeout）。返回取消函数。 */
export function onIdle(callback: () => void, timeoutMs = 3000): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let cancelled = false;
  const run = () => {
    if (!cancelled) callback();
  };
  const ric = (window as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
    .requestIdleCallback;
  if (typeof ric === 'function') {
    ric(run, { timeout: timeoutMs + 2000 });
  } else {
    window.setTimeout(run, timeoutMs);
  }
  return () => {
    cancelled = true;
  };
}

/** 预取表格编辑器（含 Univer 大包） */
export const prefetchSpreadsheetEditor = createPrefetch(() => import('../pages/SpreadsheetEditorPage'));

/** 预取富文本编辑器 */
export const prefetchNoteEditor = createPrefetch(() => import('../pages/NoteEditorPage'));
