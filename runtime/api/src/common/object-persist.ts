import { createHmac, createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fetchRemoteMedia, sniffMediaType } from './provenance/remote-media';
import { loadProvenanceConfig } from './provenance/provenance.config';

export const IMAGE_MEDIA_PATH = '/api/v1/ai/media';
export const IMAGE_FILE_RE = /^([a-f0-9]{32})\.(jpg|png|webp|avif)$/;
export const DEFAULT_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
export const DEFAULT_IMAGE_DOWNLOAD_TIMEOUT_MS = 30_000;

const IMAGE_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

export interface OssConfig {
  accessKeyId: string;
  accessKeySecret: string;
  bucket: string;
  endpoint: string;
  publicBase: string;
  prefix: string;
}

export interface PersistedMedia {
  url: string;
  bytes: number;
  mimeType: string;
  storage: 'oss' | 'local';
  file?: string;
}

export interface PersistMediaOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<string[]>;
  now?: () => Date;
  tenantId?: string;
  userId?: string;
  kind?: 'image' | 'video';
}

let warnedMissingOss = false;

function trim(value: string | undefined): string {
  return String(value ?? '').trim();
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function ossEndpoint(env: Record<string, string | undefined>): string {
  const explicit = trim(env.ALIYUN_OSS_ENDPOINT).replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (explicit) return explicit;
  const region = trim(env.ALIYUN_OSS_REGION).replace(/^https?:\/\//i, '');
  if (!region) return '';
  if (region.includes('.')) return region.replace(/\/+$/, '');
  const host = region.startsWith('oss-') ? region : `oss-${region}`;
  return `${host}.aliyuncs.com`;
}

export function loadOssConfig(env: Record<string, string | undefined> = process.env): OssConfig | null {
  const accessKeyId = trim(env.ALIYUN_OSS_ACCESS_KEY_ID);
  const accessKeySecret = trim(env.ALIYUN_OSS_ACCESS_KEY_SECRET);
  const bucket = trim(env.ALIYUN_OSS_BUCKET);
  const endpoint = ossEndpoint(env);
  if (!accessKeyId || !accessKeySecret || !bucket || !endpoint) return null;
  const publicBase = (trim(env.ALIYUN_OSS_PUBLIC_BASE_URL) || trim(env.ALIYUN_OSS_PUBLIC_BASE)).replace(/\/+$/, '') || `https://${bucket}.${endpoint}`;
  const prefix = trim(env.ALIYUN_OSS_PREFIX).replace(/^\/+|\/+$/g, '') || 'videos';
  return { accessKeyId, accessKeySecret, bucket, endpoint, publicBase, prefix };
}

export function imageStoreDir(env: Record<string, string | undefined> = process.env): string {
  return trim(env.IMAGE_STORE_DIR) || trim(env.MEDIA_STORE_DIR) || path.join(process.cwd(), 'data', 'persisted-images');
}

export function imagePublicBase(env: Record<string, string | undefined> = process.env): string {
  return (trim(env.MEDIA_PUBLIC_BASE_URL) || trim(env.VIDEO_PUBLIC_BASE_URL)).replace(/\/+$/, '');
}

export function localImagePublicUrl(file: string, publicBase: string): string {
  return `${publicBase}${IMAGE_MEDIA_PATH}/${file}`;
}

function warnMissingOssOnce(): void {
  if (warnedMissingOss) return;
  warnedMissingOss = true;
  console.warn('[object-persist] 未配置阿里云 OSS（ALIYUN_OSS_ACCESS_KEY_ID / SECRET / BUCKET 以及 ENDPOINT 或 REGION），生成媒体将写入本地持久化目录，并由 /api/v1/ai/media/ 或 /api/v1/video/media/ 提供访问');
}

export function resetObjectPersistWarningsForTests(): void {
  warnedMissingOss = false;
}

function rfc1123(date: Date): string {
  return date.toUTCString();
}

/** Aliyun OSS V1 signature for PutObject. Never log the secret or the signed string. */
export function signOssPut(opts: {
  secret: string;
  bucket: string;
  objectKey: string;
  contentType: string;
  contentMd5: string;
  date: string;
  acl?: string;
}): string {
  const acl = opts.acl ?? 'public-read';
  const canonicalHeaders = `x-oss-object-acl:${acl}\n`;
  const resource = `/${opts.bucket}/${opts.objectKey}`;
  const stringToSign = `PUT\n${opts.contentMd5}\n${opts.contentType}\n${opts.date}\n${canonicalHeaders}${resource}`;
  return createHmac('sha1', opts.secret).update(stringToSign).digest('base64');
}

export async function uploadObjectToOss(
  buffer: Buffer,
  mimeType: string,
  oss: OssConfig,
  objectKey: string,
  opts: PersistMediaOptions = {},
): Promise<string> {
  const date = rfc1123(opts.now ? opts.now() : new Date());
  const contentMd5 = createHash('md5').update(buffer).digest('base64');
  const signature = signOssPut({
    secret: oss.accessKeySecret,
    bucket: oss.bucket,
    objectKey,
    contentType: mimeType,
    contentMd5,
    date,
  });
  const url = `https://${oss.bucket}.${oss.endpoint}/${objectKey}`;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl(url, {
    method: 'PUT',
    headers: {
      Date: date,
      'Content-Type': mimeType,
      'Content-MD5': contentMd5,
      'Content-Length': String(buffer.length),
      'x-oss-object-acl': 'public-read',
      Authorization: `OSS ${oss.accessKeyId}:${signature}`,
    },
    body: new Uint8Array(buffer),
  });
  if (!res.ok) throw new Error(`oss upload failed (${res.status})`);
  return `${oss.publicBase}/${objectKey}`;
}

export function isPersistedMediaUrl(url: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const value = String(url ?? '').trim();
  if (!value) return false;
  if (value.startsWith(`${IMAGE_MEDIA_PATH}/`) || value.startsWith('/api/v1/video/media/') || value.startsWith('/api/v1/materials/file/')) return true;
  try {
    const parsed = new URL(value, 'https://local.invalid');
    if (parsed.pathname.includes(`${IMAGE_MEDIA_PATH}/`) || parsed.pathname.includes('/api/v1/video/media/') || parsed.pathname.includes('/api/v1/materials/file/')) {
      return true;
    }
    const oss = loadOssConfig(env);
    if (oss && (value.startsWith(`${oss.publicBase}/`) || parsed.hostname === `${oss.bucket}.${oss.endpoint}`)) return true;
    return false;
  } catch {
    return false;
  }
}

export function needsPersistRemoteUrl(url: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const value = String(url ?? '').trim();
  if (!/^https:\/\//i.test(value)) return false;
  return !isPersistedMediaUrl(value, env);
}

export async function readPersistedImage(file: string, env: Record<string, string | undefined> = process.env): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!IMAGE_FILE_RE.test(file)) return null;
  try {
    const buffer = await fs.promises.readFile(path.join(imageStoreDir(env), file));
    const ext = file.split('.').pop() || '';
    return { buffer, mimeType: MIME_BY_EXT[ext] };
  } catch {
    return null;
  }
}

async function putLocalImage(buffer: Buffer, mimeType: string, env: Record<string, string | undefined>): Promise<{ file: string; bytes: number }> {
  const ext = IMAGE_EXT[mimeType];
  if (!ext) throw new Error(`unsupported image type ${mimeType}`);
  const dir = imageStoreDir(env);
  await fs.promises.mkdir(dir, { recursive: true });
  const file = `${randomBytes(16).toString('hex')}.${ext}`;
  const tmp = path.join(dir, `.${file}.tmp`);
  await fs.promises.writeFile(tmp, buffer, { mode: 0o640 });
  await fs.promises.rename(tmp, path.join(dir, file));
  return { file, bytes: buffer.length };
}

function imageObjectKey(oss: OssConfig, mimeType: string): string {
  const ext = IMAGE_EXT[mimeType] || 'bin';
  return `images/${randomBytes(16).toString('hex')}.${ext}`;
}

/**
 * Store a generated image buffer on OSS when configured, otherwise on local disk.
 * Never throws to the caller of persistGeneratedImageBufferSafe.
 */
export async function persistGeneratedImageBuffer(
  buffer: Buffer,
  mimeType: string,
  opts: PersistMediaOptions = {},
): Promise<PersistedMedia> {
  const env = opts.env ?? process.env;
  const oss = loadOssConfig(env);
  if (oss) {
    try {
      const url = await uploadObjectToOss(buffer, mimeType, oss, imageObjectKey(oss, mimeType), opts);
      return { url, bytes: buffer.length, mimeType, storage: 'oss' };
    } catch (error) {
      console.warn(`[object-persist] OSS 上传失败，改写入本地目录：${error instanceof Error ? error.message : 'error'}`);
    }
  } else {
    warnMissingOssOnce();
  }
  const stored = await putLocalImage(buffer, mimeType, env);
  if (opts.tenantId) {
    const { rememberMediaOwner } = await import('./media-access');
    await rememberMediaOwner('ai', stored.file, { tenantId: opts.tenantId, userId: opts.userId }, env).catch(() => undefined);
  }
  return {
    url: localImagePublicUrl(stored.file, imagePublicBase(env)),
    bytes: stored.bytes,
    mimeType,
    storage: 'local',
    file: stored.file,
  };
}

async function downloadProviderImage(url: string, opts: PersistMediaOptions): Promise<{ buffer: Buffer; mimeType: string }> {
  const env = opts.env ?? process.env;
  const downloaded = await fetchRemoteMedia(url, {
    maxBytes: positiveInt(env.IMAGE_MAX_BYTES, DEFAULT_IMAGE_MAX_BYTES),
    timeoutMs: positiveInt(env.IMAGE_DOWNLOAD_TIMEOUT_MS, DEFAULT_IMAGE_DOWNLOAD_TIMEOUT_MS),
    fetchImpl: opts.fetchImpl,
    lookup: opts.lookup,
  });
  const mimeType = downloaded.mimeType.startsWith('image/') ? downloaded.mimeType : sniffMediaType(downloaded.buffer);
  if (!mimeType || !IMAGE_EXT[mimeType]) throw new Error('media format is not a supported image');
  return { buffer: downloaded.buffer, mimeType };
}

function localAiMediaFile(url: string): string | null {
  const value = String(url ?? '').trim();
  const index = value.indexOf(`${IMAGE_MEDIA_PATH}/`);
  if (index < 0) return null;
  const file = value.slice(index + IMAGE_MEDIA_PATH.length + 1).split(/[?#]/)[0];
  return IMAGE_FILE_RE.test(file) ? file : null;
}

/**
 * Download a provider image URL and persist it.
 * Returns null on download/store failure so the caller can keep the original URL.
 */
export async function persistGeneratedImage(sourceUrl: string, opts: PersistMediaOptions = {}): Promise<PersistedMedia | null> {
  const env = opts.env ?? process.env;
  const value = String(sourceUrl ?? '').trim();
  if (!value) return null;
  try {
    if (isPersistedMediaUrl(value, env) && loadOssConfig(env) && localAiMediaFile(value)) {
      const file = localAiMediaFile(value)!;
      const local = await readPersistedImage(file, env);
      if (!local) return null;
      return persistGeneratedImageBuffer(local.buffer, local.mimeType, opts);
    }
    if (isPersistedMediaUrl(value, env) || value.startsWith('data:')) {
      return { url: value, bytes: 0, mimeType: 'image/png', storage: value.startsWith('http') && loadOssConfig(env) ? 'oss' : 'local' };
    }
    if (!needsPersistRemoteUrl(value, env)) return null;
    const media = await downloadProviderImage(value, opts);
    return persistGeneratedImageBuffer(media.buffer, media.mimeType, opts);
  } catch (error) {
    console.warn(`[object-persist] 图片持久化失败 host=${safeHost(value)}：${error instanceof Error ? error.message : 'error'}`);
    return null;
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).host || 'invalid-host';
  } catch {
    return 'invalid-host';
  }
}

/** Used by generateImage: persist when possible, otherwise keep the original URL. */
export async function persistGeneratedImageOrKeep(
  sourceUrl: string,
  opts: PersistMediaOptions = {},
): Promise<string> {
  const persisted = await persistGeneratedImage(sourceUrl, opts);
  return persisted?.url || sourceUrl;
}

export function provenanceMediaDir(env: Record<string, string | undefined> = process.env): string {
  return loadProvenanceConfig(env as NodeJS.ProcessEnv).mediaDir;
}
