import { createHmac, createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fetchRemoteMedia, RemoteMediaError, sniffMediaType } from '../../common/provenance/remote-media';

export const VIDEO_MEDIA_PATH = '/api/v1/video/media';
export const VIDEO_FILE_RE = /^([a-f0-9]{32})\.mp4$/;
export const DEFAULT_VIDEO_MAX_BYTES = 80 * 1024 * 1024;
export const DEFAULT_VIDEO_DOWNLOAD_TIMEOUT_MS = 60_000;

export interface VideoPersistConfig {
  storeDir: string;
  publicBase: string;
  maxBytes: number;
  timeoutMs: number;
  oss: OssConfig | null;
}

export interface OssConfig {
  accessKeyId: string;
  accessKeySecret: string;
  bucket: string;
  endpoint: string;
  publicBase: string;
  prefix: string;
}

export interface PersistedVideo {
  url: string;
  bytes: number;
  mimeType: string;
  storage: 'oss' | 'local';
  file?: string;
}

export interface PersistVideoOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<string[]>;
  now?: () => Date;
  tenantId?: string;
  userId?: string;
  aspectRatio?: '9:16' | '16:9';
}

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

export function loadVideoPersistConfig(env: Record<string, string | undefined> = process.env): VideoPersistConfig {
  const publicBase = (trim(env.VIDEO_PUBLIC_BASE_URL) || trim(env.MEDIA_PUBLIC_BASE_URL)).replace(/\/+$/, '');
  return {
    storeDir: trim(env.VIDEO_STORE_DIR) || path.join(process.cwd(), 'data', 'persisted-videos'),
    publicBase,
    maxBytes: positiveInt(env.VIDEO_MAX_BYTES, DEFAULT_VIDEO_MAX_BYTES),
    timeoutMs: positiveInt(env.VIDEO_DOWNLOAD_TIMEOUT_MS, DEFAULT_VIDEO_DOWNLOAD_TIMEOUT_MS),
    oss: loadOssConfig(env),
  };
}

/** Host only — never include query strings (MiniMax download URLs carry auth_key). */
export function safeMediaHost(url: string): string {
  try {
    return new URL(url).host || 'invalid-host';
  } catch {
    return 'invalid-host';
  }
}

export function isEphemeralVideoUrl(url: string | null | undefined): boolean {
  const value = String(url ?? '').trim();
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const parsed = new URL(value);
    if (parsed.searchParams.has('auth_key')) return true;
    const host = parsed.hostname.toLowerCase();
    return /(^|\.)((minimaxi?|minimax|hailuo)[a-z0-9-]*)\./.test(host) || host.includes('minimax') || host.includes('hailuo');
  } catch {
    return false;
  }
}

export function isPersistedVideoUrl(url: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const value = String(url ?? '').trim();
  if (!value) return false;
  if (value.startsWith(`${VIDEO_MEDIA_PATH}/`)) return true;
  try {
    const parsed = new URL(value, 'https://local.invalid');
    if (parsed.pathname.includes(`${VIDEO_MEDIA_PATH}/`)) return true;
    const oss = loadOssConfig(env);
    if (oss && (value.startsWith(`${oss.publicBase}/`) || parsed.hostname === `${oss.bucket}.${oss.endpoint}`)) return true;
    return /\.aliyuncs\.com$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

/** 供应商 https 外链需要落盘；已经是本地媒体路由或 OSS 地址的不再重复拉取。 */
export function needsPersist(url: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const value = String(url ?? '').trim();
  if (!/^https:\/\//i.test(value)) return false;
  return !isPersistedVideoUrl(value, env);
}

export function localVideoPublicUrl(file: string, publicBase: string): string {
  return `${publicBase}${VIDEO_MEDIA_PATH}/${file}`;
}

export class VideoFileStore {
  constructor(private readonly dir: string) {}

  directory(): string {
    return this.dir;
  }

  async put(buffer: Buffer): Promise<{ file: string; bytes: number }> {
    await fs.promises.mkdir(this.dir, { recursive: true });
    const file = `${randomBytes(16).toString('hex')}.mp4`;
    const tmp = path.join(this.dir, `.${file}.tmp`);
    await fs.promises.writeFile(tmp, buffer, { mode: 0o640 });
    await fs.promises.rename(tmp, path.join(this.dir, file));
    return { file, bytes: buffer.length };
  }

  async stat(file: string): Promise<{ path: string; bytes: number } | null> {
    if (!VIDEO_FILE_RE.test(file)) return null;
    try {
      const full = path.join(this.dir, file);
      const stat = await fs.promises.stat(full);
      if (!stat.isFile()) return null;
      return { path: full, bytes: stat.size };
    } catch {
      return null;
    }
  }
}

function rfc1123(date: Date): string {
  return date.toUTCString();
}

/** Aliyun OSS V1 signature for PutObject. Exported for unit tests; never log the secret or the signed string. */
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

export async function uploadVideoToOss(
  buffer: Buffer,
  mimeType: string,
  oss: OssConfig,
  opts: PersistVideoOptions = {},
): Promise<string> {
  const objectKey = `${oss.prefix}/${randomBytes(16).toString('hex')}.mp4`;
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

async function downloadProviderVideo(url: string, cfg: VideoPersistConfig, opts: PersistVideoOptions): Promise<{ buffer: Buffer; mimeType: string }> {
  const downloaded = await fetchRemoteMedia(url, {
    maxBytes: cfg.maxBytes,
    timeoutMs: cfg.timeoutMs,
    fetchImpl: opts.fetchImpl,
    lookup: opts.lookup,
  });
  const mimeType = downloaded.mimeType === 'video/quicktime' ? 'video/mp4' : downloaded.mimeType;
  if (mimeType !== 'video/mp4' && sniffMediaType(downloaded.buffer) !== 'video/mp4') {
    throw new RemoteMediaError('media format is not mp4');
  }
  return { buffer: downloaded.buffer, mimeType: 'video/mp4' };
}

/**
 * Download a provider URL and store it on OSS (when configured) or local disk.
 * Returns null on any failure so the caller can keep the original URL without crashing.
 */
export async function persistGeneratedVideo(sourceUrl: string, opts: PersistVideoOptions = {}): Promise<PersistedVideo | null> {
  const env = opts.env ?? process.env;
  const cfg = loadVideoPersistConfig(env);
  try {
    const media = await downloadProviderVideo(sourceUrl, cfg, opts);
    let buffer = media.buffer;
    if (opts.aspectRatio === '9:16' || opts.aspectRatio === '16:9') {
      const { enforceRequestedAspect } = await import('./video-aspect');
      const enforced = await enforceRequestedAspect(buffer, opts.aspectRatio);
      buffer = enforced.buffer;
    }
    if (cfg.oss) {
      try {
        const url = await uploadVideoToOss(buffer, media.mimeType, cfg.oss, opts);
        return { url, bytes: buffer.length, mimeType: media.mimeType, storage: 'oss' };
      } catch {
        // OSS 失败时落到本地目录，避免素材只剩会过期的供应商外链。
      }
    }
    const stored = await new VideoFileStore(cfg.storeDir).put(buffer);
    if (opts.tenantId) {
      const { rememberMediaOwner } = await import('../../common/media-access');
      await rememberMediaOwner('video', stored.file, { tenantId: opts.tenantId, userId: opts.userId }, env).catch(() => undefined);
    }
    return {
      url: localVideoPublicUrl(stored.file, cfg.publicBase),
      bytes: stored.bytes,
      mimeType: media.mimeType,
      storage: 'local',
      file: stored.file,
    };
  } catch {
    return null;
  }
}
