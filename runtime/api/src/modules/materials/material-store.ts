import { createHmac, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { sniffMediaType } from '../../common/provenance/remote-media';

export const MATERIAL_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const MATERIAL_VIDEO_MAX_BYTES = 50 * 1024 * 1024;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

const FILE_RE = /^([a-f0-9]{32})\.(jpg|png|webp|mp4|mov)$/;
const MIME_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime' };

export interface StoredMaterialFile {
  file: string;
  mimeType: string;
  bytes: number;
  url: string;
  storage: 'oss' | 'local';
}

export function materialStoreDir(env: NodeJS.ProcessEnv = process.env): string {
  return String(env.MATERIAL_STORE_DIR ?? '').trim() || path.join(process.cwd(), 'data', 'materials');
}

export function ossConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    String(env.ALIYUN_OSS_ACCESS_KEY_ID ?? '').trim()
    && String(env.ALIYUN_OSS_ACCESS_KEY_SECRET ?? '').trim()
    && String(env.ALIYUN_OSS_BUCKET ?? '').trim()
    && String(env.ALIYUN_OSS_ENDPOINT ?? '').trim(),
  );
}

export function inspectMaterialBuffer(buffer: Buffer): { mimeType: string; kind: 'image' | 'video' } {
  const mimeType = sniffMediaType(buffer);
  if (!mimeType || !EXT[mimeType]) {
    throw new Error('只支持 JPG、PNG、WEBP 图片和 MP4、MOV 视频');
  }
  const kind = mimeType.startsWith('video/') ? 'video' : 'image';
  const limit = kind === 'video' ? MATERIAL_VIDEO_MAX_BYTES : MATERIAL_IMAGE_MAX_BYTES;
  if (buffer.length > limit) {
    throw new Error(kind === 'video' ? '视频不能超过 50 MB' : '图片不能超过 8 MB');
  }
  if (buffer.length < 24) throw new Error('文件太小或已经损坏，请换一个文件');
  return { mimeType, kind };
}

async function putLocal(buffer: Buffer, mimeType: string, env: NodeJS.ProcessEnv): Promise<StoredMaterialFile> {
  const dir = materialStoreDir(env);
  await fs.promises.mkdir(dir, { recursive: true });
  const file = `${randomBytes(16).toString('hex')}.${EXT[mimeType]}`;
  const tmp = path.join(dir, `.${file}.tmp`);
  await fs.promises.writeFile(tmp, buffer, { mode: 0o640 });
  await fs.promises.rename(tmp, path.join(dir, file));
  return { file, mimeType, bytes: buffer.length, url: `/api/v1/materials/file/${file}`, storage: 'local' };
}

export async function readLocalMaterial(file: string, env: NodeJS.ProcessEnv = process.env): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!FILE_RE.test(file)) return null;
  try {
    const buffer = await fs.promises.readFile(path.join(materialStoreDir(env), file));
    const ext = file.split('.').pop() || '';
    return { buffer, mimeType: MIME_BY_EXT[ext] };
  } catch {
    return null;
  }
}

function ossHost(env: NodeJS.ProcessEnv): { host: string; bucket: string; endpoint: string } {
  const bucket = String(env.ALIYUN_OSS_BUCKET ?? '').trim();
  const endpoint = String(env.ALIYUN_OSS_ENDPOINT ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return { host: `${bucket}.${endpoint}`, bucket, endpoint };
}

async function putOss(buffer: Buffer, mimeType: string, env: NodeJS.ProcessEnv, fetchImpl: typeof fetch): Promise<StoredMaterialFile> {
  const { host, bucket } = ossHost(env);
  const file = `${randomBytes(16).toString('hex')}.${EXT[mimeType]}`;
  const object = `materials/${file}`;
  const date = new Date().toUTCString();
  const canonical = `PUT\n\n${mimeType}\n${date}\n/${bucket}/${object}`;
  const signature = createHmac('sha1', String(env.ALIYUN_OSS_ACCESS_KEY_SECRET ?? '').trim()).update(canonical).digest('base64');
  const keyId = String(env.ALIYUN_OSS_ACCESS_KEY_ID ?? '').trim();
  const res = await fetchImpl(`https://${host}/${object}`, {
    method: 'PUT',
    headers: {
      Date: date,
      'Content-Type': mimeType,
      Authorization: `OSS ${keyId}:${signature}`,
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) throw new Error('对象存储上传失败，请稍后重试');
  const publicBase = String(env.ALIYUN_OSS_PUBLIC_BASE ?? '').trim().replace(/\/+$/, '') || `https://${host}`;
  return { file, mimeType, bytes: buffer.length, url: `${publicBase}/${object}`, storage: 'oss' };
}

/** 配置了阿里云 OSS 时优先走 OSS；否则落到本地目录，经受控路由返回可访问地址。 */
export async function storeMaterialFile(
  buffer: Buffer,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredMaterialFile> {
  const inspected = inspectMaterialBuffer(buffer);
  if (ossConfigured(env)) return putOss(buffer, inspected.mimeType, env, fetchImpl);
  return putLocal(buffer, inspected.mimeType, env);
}
