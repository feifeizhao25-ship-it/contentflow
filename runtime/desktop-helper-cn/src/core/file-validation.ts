import path from 'node:path';

export const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov', '.m4v'] as const;
export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif'] as const;
export const MIN_LARGE_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
export const BROWSER_EXTENSION_MEMORY_LIMIT = 48 * 1024 * 1024;

export type MediaKind = 'video' | 'image' | 'cover';

export interface LocalMediaFile {
  path: string;
  filename: string;
  kind: MediaKind;
  size: number;
  mimeType: string;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export function extensionOf(filePath: string): string {
  return path.extname(String(filePath || '')).toLowerCase();
}

export function mimeForPath(filePath: string): string {
  return MIME_BY_EXT[extensionOf(filePath)] || 'application/octet-stream';
}

export function assertSafeLocalPath(filePath: string): string {
  const raw = String(filePath || '').trim();
  if (!raw) throw new Error('请选择本地素材文件');
  if (raw.includes('\0')) throw new Error('文件路径无效');
  const resolved = path.resolve(raw);
  if (resolved.split(path.sep).includes('..')) throw new Error('文件路径无效');
  const base = path.basename(resolved).toLowerCase();
  if (['cookies', 'cookies.sqlite', 'cookies-journal', 'session.json'].includes(base)) {
    throw new Error('不能选择登录信息或会话文件');
  }
  return resolved;
}

export function classifyMedia(filePath: string): MediaKind {
  const ext = extensionOf(filePath);
  if ((VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return 'video';
  if ((IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return 'image';
  throw new Error('只支持常见视频和图片格式');
}

export function validateLocalMedia(input: {
  path: string;
  size: number;
  kind?: MediaKind;
}): LocalMediaFile {
  const resolved = assertSafeLocalPath(input.path);
  const kind = input.kind || classifyMedia(resolved);
  const size = Number(input.size);
  if (!Number.isFinite(size) || size <= 0) throw new Error('素材文件是空的，请重新选择');
  if (kind === 'video') {
    if (size > MAX_VIDEO_BYTES) throw new Error('视频超过 2GB，请压缩后再选择');
  } else if (size > MAX_IMAGE_BYTES) {
    throw new Error('单张图片超过 30MB，请压缩后再选择');
  }
  return {
    path: resolved,
    filename: path.basename(resolved),
    kind,
    size,
    mimeType: mimeForPath(resolved),
  };
}

export function describeLargeVideo(size: number): string {
  if (size > BROWSER_EXTENSION_MEMORY_LIMIT) {
    return '该视频超过浏览器助手的内存上限，将由桌面助手从本机直接放入发布页上传框。';
  }
  if (size >= MIN_LARGE_VIDEO_BYTES) {
    return '已识别为大视频，将从本机直接放入发布页上传框。';
  }
  return '素材将从本机直接放入发布页上传框。';
}

export function validateMediaBatch(files: Array<{ path: string; size: number; kind?: MediaKind }>): LocalMediaFile[] {
  if (!files.length) throw new Error('请至少选择一个本地素材');
  const videos = files.filter((item) => (item.kind || classifyMedia(item.path)) === 'video');
  if (videos.length > 1) throw new Error('一次只放入一个视频');
  return files.map((item) => validateLocalMedia(item));
}
