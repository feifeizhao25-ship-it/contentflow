/**
 * 生成媒体（封面图、短视频）的登录与租户归属。
 *
 * 文件名仍是 128 位随机值，但地址不再公开：必须登录，且只能读本工作区的文件。
 * 网页 <img>/<video> 走同源 Cookie，由 Next 代理换成 Authorization。
 * 移动端原生播放器往往只能带 URL，因此另发短时签名参数 media_exp / media_tid / media_sig。
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { loadProvenanceConfig } from './provenance/provenance.config';
import { loadVideoPersistConfig } from '../modules/video/video-persist';
import { imageStoreDir } from './object-persist';

export const AI_MEDIA_FILE_RE = /^([a-f0-9]{32})\.(jpg|png|webp|avif|mp4|mov)$/;
export const VIDEO_MEDIA_FILE_RE = /^([a-f0-9]{32})\.mp4$/;
export const MEDIA_SIGN_TTL_SEC = 60 * 60;

export type MediaKind = 'ai' | 'video';
export type MediaAccess = 'ok' | 'forbidden' | 'missing';

export interface MediaOwner {
  tenantId: string;
  userId?: string;
}

export interface MediaPrincipal {
  tenantId: string;
  userId: string;
  signed: boolean;
}

function ownerPath(dir: string, file: string): string {
  return path.join(dir, `${file}.owner.json`);
}

export function mediaStoreDir(kind: MediaKind, env: Record<string, string | undefined> = process.env): string {
  if (kind === 'video') return loadVideoPersistConfig(env).storeDir;
  return imageStoreDir(env) || loadProvenanceConfig(env).mediaDir;
}

export async function rememberMediaOwner(
  kind: MediaKind,
  file: string,
  owner: MediaOwner,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const name = String(file || '').trim();
  const tenantId = String(owner.tenantId || '').trim();
  if (!name || !tenantId) return;
  const dir = mediaStoreDir(kind, env);
  await fs.promises.mkdir(dir, { recursive: true });
  const payload = JSON.stringify({ tenantId, userId: owner.userId || null, savedAt: new Date().toISOString() });
  await fs.promises.writeFile(ownerPath(dir, name), payload, { mode: 0o640 });
}

export async function readMediaOwner(
  kind: MediaKind,
  file: string,
  env: Record<string, string | undefined> = process.env,
): Promise<MediaOwner | null> {
  try {
    const raw = await fs.promises.readFile(ownerPath(mediaStoreDir(kind, env), file), 'utf8');
    const parsed = JSON.parse(raw) as { tenantId?: unknown; userId?: unknown };
    const tenantId = String(parsed?.tenantId ?? '').trim();
    if (!tenantId) return null;
    return { tenantId, userId: parsed?.userId ? String(parsed.userId) : undefined };
  } catch {
    return null;
  }
}

export function mediaFileFromUrl(url: string | null | undefined, kind: MediaKind): string | null {
  const value = String(url ?? '').trim();
  if (!value) return null;
  const needle = kind === 'video' ? '/api/v1/video/media/' : '/api/v1/ai/media/';
  const index = value.indexOf(needle);
  if (index < 0) return null;
  const file = value.slice(index + needle.length).split(/[?#]/)[0];
  const ok = kind === 'video' ? VIDEO_MEDIA_FILE_RE.test(file) : AI_MEDIA_FILE_RE.test(file);
  return ok ? file : null;
}

export async function rememberMediaOwnerFromUrl(
  url: string | null | undefined,
  owner: MediaOwner,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const ai = mediaFileFromUrl(url, 'ai');
  if (ai) await rememberMediaOwner('ai', ai, owner, env);
  const video = mediaFileFromUrl(url, 'video');
  if (video) await rememberMediaOwner('video', video, owner, env);
}

function needleFor(kind: MediaKind, file: string): string {
  return kind === 'video' ? `/video/media/${file}` : `/ai/media/${file}`;
}

async function referencedByTenant(prisma: any, tenantId: string | undefined, needle: string): Promise<boolean> {
  const contains = { contains: needle };
  const tenant = tenantId ? { tenant_id: tenantId } : {};
  const checks: Array<Promise<unknown>> = [];
  if (prisma?.material?.findFirst) {
    checks.push(prisma.material.findFirst({ where: { ...tenant, file_url: contains }, select: { id: true } }));
  }
  if (prisma?.content?.findFirst) {
    checks.push(prisma.content.findFirst({
      where: { ...tenant, OR: [{ cover_url: contains }, { media_urls: { array_contains: needle } as never }] },
      select: { id: true },
    }).catch(() => prisma.content.findFirst({ where: { ...tenant, cover_url: contains }, select: { id: true } })));
  }
  if (prisma?.videoJob?.findFirst) {
    checks.push(prisma.videoJob.findFirst({
      where: { ...tenant, OR: [{ video_url: contains }, { poster_url: contains }] },
      select: { id: true },
    }));
  }
  if (prisma?.aIGeneration?.findFirst) {
    checks.push(prisma.aIGeneration.findFirst({
      where: { ...tenant, output_content: contains },
      select: { id: true },
    }));
  }
  const rows = await Promise.all(checks.map((item) => item.catch(() => null)));
  return rows.some(Boolean);
}

export async function mediaFileAccess(
  prisma: unknown,
  tenantId: string,
  file: string,
  kind: MediaKind,
  env: Record<string, string | undefined> = process.env,
): Promise<MediaAccess> {
  const valid = kind === 'video' ? VIDEO_MEDIA_FILE_RE.test(file) : AI_MEDIA_FILE_RE.test(file);
  if (!valid) return 'missing';
  const owner = await readMediaOwner(kind, file, env);
  if (owner?.tenantId === tenantId) return 'ok';
  if (owner && owner.tenantId !== tenantId) return 'forbidden';
  const needle = needleFor(kind, file);
  if (await referencedByTenant(prisma, tenantId, needle)) return 'ok';
  if (await referencedByTenant(prisma, undefined, needle)) return 'forbidden';
  return 'missing';
}

function mediaSecret(env: Record<string, string | undefined> = process.env): string {
  return String(env.JWT_SECRET ?? '').trim();
}

export function signMediaQuery(
  file: string,
  tenantId: string,
  env: Record<string, string | undefined> = process.env,
  nowSec = Math.floor(Date.now() / 1000),
  ttlSec = MEDIA_SIGN_TTL_SEC,
): { media_exp: string; media_tid: string; media_sig: string } | null {
  const secret = mediaSecret(env);
  if (!secret || !file || !tenantId) return null;
  const exp = String(nowSec + ttlSec);
  const sig = createHmac('sha256', secret).update(`${file}|${tenantId}|${exp}`).digest('hex');
  return { media_exp: exp, media_tid: tenantId, media_sig: sig };
}

export function verifyMediaQuery(
  file: string,
  query: Record<string, unknown> | undefined,
  env: Record<string, string | undefined> = process.env,
  nowSec = Math.floor(Date.now() / 1000),
): string | null {
  const secret = mediaSecret(env);
  const exp = String(query?.media_exp ?? '').trim();
  const tid = String(query?.media_tid ?? '').trim();
  const sig = String(query?.media_sig ?? '').trim();
  if (!secret || !file || !exp || !tid || !/^[a-f0-9]{64}$/.test(sig)) return null;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < nowSec) return null;
  const expected = createHmac('sha256', secret).update(`${file}|${tid}|${exp}`).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return tid;
}

export function appendSignedMediaQuery(url: string, tenantId: string, env: Record<string, string | undefined> = process.env): string {
  const value = String(url ?? '').trim();
  if (!value) return value;
  const file = mediaFileFromUrl(value, 'ai') || mediaFileFromUrl(value, 'video');
  if (!file) return value;
  const signed = signMediaQuery(file, tenantId, env);
  if (!signed) return value;
  const join = value.includes('?') ? '&' : '?';
  return `${value}${join}media_exp=${encodeURIComponent(signed.media_exp)}&media_tid=${encodeURIComponent(signed.media_tid)}&media_sig=${encodeURIComponent(signed.media_sig)}`;
}

function bearerToken(req: Request): string {
  const header = String(req.headers?.authorization ?? '');
  const match = /^Bearer\s+(\S+)/i.exec(header);
  return match ? match[1] : '';
}

export async function resolveMediaPrincipal(
  req: Request,
  file: string,
  jwt: JwtService,
  prisma: { user: { findUnique: (args: unknown) => Promise<{ id: string; tenant_id: string; status: string } | null> } },
  env: Record<string, string | undefined> = process.env,
): Promise<MediaPrincipal> {
  const signedTenant = verifyMediaQuery(file, req.query as Record<string, unknown>, env);
  if (signedTenant) return { tenantId: signedTenant, userId: 'media-signed', signed: true };

  const token = bearerToken(req);
  if (!token) throw new UnauthorizedException('请先登录');
  let payload: { sub?: string; type?: string };
  try {
    payload = jwt.verify(token);
  } catch {
    throw new UnauthorizedException('请先登录');
  }
  if (!payload?.sub || payload.type === 'refresh') throw new UnauthorizedException('请先登录');
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, tenant_id: true, status: true },
  });
  if (!user || user.status !== 'active') throw new UnauthorizedException('登录状态已失效，请重新登录');
  return { tenantId: user.tenant_id, userId: user.id, signed: false };
}
