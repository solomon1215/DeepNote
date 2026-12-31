import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPrefetch, onIdle } from '../prefetchModules';

describe('createPrefetch', () => {
  it('多次调用只触发一次加载', async () => {
    const loader = vi.fn(() => Promise.resolve());
    const prefetch = createPrefetch(loader);

    prefetch();
    prefetch();
    prefetch();

    expect(loader).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    await Promise.resolve();

    // 完成后再调用也不再触发
    prefetch();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('加载失败后允许重试', async () => {
    let attempt = 0;
    const loader = vi.fn(() => {
      attempt += 1;
      return attempt === 1 ? Promise.reject(new Error('net')) : Promise.resolve();
    });
    const prefetch = createPrefetch(loader);

    prefetch();
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    // 等失败结果传播、catch 处理完毕
    await new Promise((r) => setTimeout(r, 0));

    prefetch();
    await vi.waitFor(() => expect(attempt).toBe(2));
  });
});

describe('onIdle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('超时后执行回调并支持取消', () => {
    const cb = vi.fn();
    onIdle(cb, 1000);
    vi.advanceTimersByTime(999);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);

    const cb2 = vi.fn();
    const cancel = onIdle(cb2, 1000);
    cancel();
    vi.advanceTimersByTime(2000);
    expect(cb2).not.toHaveBeenCalled();
  });
});
