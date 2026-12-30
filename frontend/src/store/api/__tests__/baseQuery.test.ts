import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseQueryWithResult } from '../baseQuery';

const mockFetch = vi.fn();
const mockAssign = vi.fn();

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
    clone() { return this; },
  };
}

const RealRequest = globalThis.Request;

/** jsdom 下 Node 的 Request 不接受相对路径，补齐 origin 模拟浏览器行为 */
class BrowserLikeRequest extends RealRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    const url = typeof input === 'string' && input.startsWith('/')
      ? `http://localhost:3000${input}`
      : input;
    super(url as RequestInfo | URL, init);
  }
}

describe('baseQueryWithResult', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    vi.stubGlobal('Request', BrowserLikeRequest);
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/', href: 'http://localhost:3000/', origin: 'http://localhost:3000', assign: mockAssign },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    mockFetch.mockReset();
    mockAssign.mockReset();
    localStorage.clear();
  });

  it('成功响应解包 data 并附带 Bearer 头', async () => {
    localStorage.setItem('notebook-token', 'jwt-token');
    mockFetch.mockResolvedValue(jsonResponse({ code: 200, msg: 'ok', data: { id: 1 } }));

    const result = await baseQueryWithResult({ url: '/notes/1' }, {} as any, undefined);

    expect(result).toEqual({ data: { id: 1 } });
    const req = mockFetch.mock.calls[0][0] as Request;
    expect(req.url).toBe('http://localhost:3000/api/notes/1');
    expect(req.headers.get('Authorization')).toBe('Bearer jwt-token');
  });

  it('非 200 业务码转成 { error: { status: custom, data: msg } }', async () => {
    mockFetch.mockResolvedValue(jsonResponse({ code: 400, msg: '参数错误', data: null }));

    const result = await baseQueryWithResult({ url: '/notes' }, {} as any, undefined);

    expect(result).toEqual({ error: { status: 'custom', data: '参数错误' } });
    expect(mockAssign).not.toHaveBeenCalled();
  });

  it('HTTP 401 清理凭据并跳转登录', async () => {
    localStorage.setItem('notebook-token', 'expired');
    localStorage.setItem('notebook-user', '{"id":1}');
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ code: 401, msg: '未登录' }, 401))
      .mockResolvedValueOnce(jsonResponse({ code: 200, msg: 'ok', data: null }));

    const result = await baseQueryWithResult({ url: '/notes' }, {} as any, undefined);

    expect(result).toHaveProperty('error');
    expect(localStorage.getItem('notebook-token')).toBeNull();
    expect(localStorage.getItem('notebook-user')).toBeNull();
    expect(mockFetch.mock.calls[1][0]).toBe('/api/auth/logout');
    expect(mockAssign).toHaveBeenCalledWith('/login');
  });

  it('业务码 401 同样触发登出与跳转', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ code: 401, msg: '令牌过期' }))
      .mockResolvedValueOnce(jsonResponse({ code: 200, msg: 'ok', data: null }));

    const result = await baseQueryWithResult({ url: '/notes' }, {} as any, undefined);

    expect(result).toEqual({ error: { status: 'custom', data: '令牌过期' } });
    expect(mockAssign).toHaveBeenCalledWith('/login');
  });
});
