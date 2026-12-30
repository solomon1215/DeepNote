import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressImageIfNeeded, uploadImageFile } from '../imageUpload';

function makeFile(name: string, type: string, size = 10): File {
  const file = new File([new Uint8Array(Math.min(size, 64))], name, { type });
  if (size > 64) {
    Object.defineProperty(file, 'size', { value: size });
  }
  return file;
}

describe('compressImageIfNeeded', () => {
  const createImageBitmap = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('createImageBitmap', createImageBitmap);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    createImageBitmap.mockReset();
  });

  it('不支持的类型与原图小文件不触发压缩', async () => {
    const smallPng = makeFile('a.png', 'image/png', 1024);
    const svg = makeFile('a.svg', 'image/svg+xml', 3 * 1024 * 1024);

    expect(await compressImageIfNeeded(smallPng)).toBe(smallPng);
    expect(await compressImageIfNeeded(svg)).toBe(svg);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('GIF 动图不压缩', async () => {
    const gif = makeFile('a.gif', 'image/gif', 5 * 1024 * 1024);
    expect(await compressImageIfNeeded(gif)).toBe(gif);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('超大非动图按最长边 2000 缩放并输出 WebP', async () => {
    const bitmap = { width: 4000, height: 3000, close: vi.fn() };
    createImageBitmap.mockResolvedValue(bitmap);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as any);
    const smallBlob = new Blob([new Uint8Array(20)], { type: 'image/webp' });
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: any) => cb(smallBlob));

    const bigPng = makeFile('photo.png', 'image/png', 3 * 1024 * 1024);
    const result = await compressImageIfNeeded(bigPng);

    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2000, 1500);
    expect(bitmap.close).toHaveBeenCalled();
    expect(result.name).toBe('photo.webp');
    expect(result.type).toBe('image/webp');
    expect(result.size).toBe(20);
  });

  it('createImageBitmap 失败时回退原文件', async () => {
    createImageBitmap.mockRejectedValue(new Error('decode failed'));
    const bigPng = makeFile('photo.png', 'image/png', 3 * 1024 * 1024);
    expect(await compressImageIfNeeded(bigPng)).toBe(bigPng);
  });
});

describe('uploadImageFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('携带 Bearer 与 noteId 上传并返回干净图片 URL', async () => {
    localStorage.setItem('notebook-token', 'test-jwt');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: 200, data: { url: '/api/files/images/a.webp' } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const url = await uploadImageFile(makeFile('a.png', 'image/png'), 42);

    expect(url).toBe('/api/files/images/a.webp');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, options] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe('/api/files/images?noteId=42');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer test-jwt');
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).get('file')).toBeTruthy();
  });

  it('业务失败时抛出后端错误信息', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: 400, msg: '不支持的图片格式' }),
    }));

    await expect(uploadImageFile(makeFile('a.svg', 'image/svg+xml')))
      .rejects.toThrow('不支持的图片格式');
  });

  it('非 JSON 错误响应时抛出 HTTP 状态码', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 413,
      json: async () => { throw new Error('not json'); },
    }));

    await expect(uploadImageFile(makeFile('a.png', 'image/png')))
      .rejects.toThrow('图片上传失败（HTTP 413）');
  });
});
