import * as path from 'node:path';

const UNSAFE_PATH = /[\0\r\n]|\$\(|`|;|\||&|<|>/;

/** 只允许落在指定根目录内的真实路径，拒绝穿越、空字节和 shell 元字符。 */
export function resolveSafePath(rootDir: string, candidate: string): string {
  const root = path.resolve(String(rootDir || ''));
  const raw = String(candidate || '');
  if (!root || !raw.trim()) {
    throw new Error('路径不能为空');
  }
  if (UNSAFE_PATH.test(raw) || raw.includes('..')) {
    throw new Error('路径不安全');
  }
  const resolved = path.resolve(root, raw);
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(prefix)) {
    throw new Error('路径超出允许目录');
  }
  return resolved;
}

export function assertSafeMediaPath(rootDir: string, candidate: string): string {
  return resolveSafePath(rootDir, candidate);
}

const SAFE_TOKEN = /^[A-Za-z0-9._-]+$/;

/** FFmpeg 参数只接受数字、固定滤镜名和安全文件名，禁止把用户原文拼进命令。 */
export function assertSafeFfmpegToken(token: string): string {
  const value = String(token ?? '');
  if (!value || UNSAFE_PATH.test(value) || value.includes('..') || value.includes('/') || value.includes('\\')) {
    throw new Error('FFmpeg 参数不安全');
  }
  if (!SAFE_TOKEN.test(value) && !/^-?[0-9]+(\.[0-9]+)?$/.test(value) && !/^-[A-Za-z0-9:_-]+$/.test(value)) {
    throw new Error('FFmpeg 参数不安全');
  }
  return value;
}

export function safeSeconds(value: number, max = 24 * 3600): string {
  if (!Number.isFinite(value) || value < 0 || value > max) {
    throw new Error('时间参数超出范围');
  }
  return value.toFixed(3);
}
