export const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const COMPRESS_THRESHOLD_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 2000;

/**
 * 非动图且超过 2MB 时，用浏览器 canvas 缩到最长边 2000px 再上传（保留 PNG/WebP 透明通道）。
 */
export async function compressImageIfNeeded(file: File): Promise<File> {
  if (!SUPPORTED_IMAGE_TYPES.includes(file.type) || file.type === 'image/gif' || file.size <= COMPRESS_THRESHOLD_BYTES) {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    let { width, height } = bitmap;
    if (width <= MAX_DIMENSION && height <= MAX_DIMENSION && file.size < 4 * 1024 * 1024) {
      bitmap.close();
      return file;
    }
    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    // 统一输出 WebP：PNG 的 canvas.toBlob 不支持 quality 有损参数，WebP 既保留透明通道又支持有损压缩
    let outType = 'image/webp';
    let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outType, 0.85));
    if (!blob || blob.type !== 'image/webp') {
      outType = 'image/jpeg';
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outType, 0.85));
    }
    if (!blob || blob.size >= file.size) {
      return file;
    }
    const ext = outType === 'image/webp' ? '.webp' : '.jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([blob], baseName + ext, { type: outType });
  } catch {
    return file;
  }
}

/**
 * 上传单张图片到后端，返回可直接写入 <img src> 的干净 URL（不带 token）。
 */
export async function uploadImageFile(file: File, noteId?: number): Promise<string> {
  const compressed = await compressImageIfNeeded(file);
  const formData = new FormData();
  formData.append('file', compressed);

  const token = localStorage.getItem('notebook-token');
  const url = '/api/files/images' + (noteId ? `?noteId=${noteId}` : '');
  const res = await fetch(url, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
    credentials: 'same-origin',
  });

  let body: any = null;
  try {
    body = await res.json();
  } catch {
    // 非 JSON 响应兜底
  }
  if (!res.ok || (body && body.code && body.code !== 200)) {
    throw new Error(body?.msg || `图片上传失败（HTTP ${res.status}）`);
  }
  return body.data.url as string;
}
