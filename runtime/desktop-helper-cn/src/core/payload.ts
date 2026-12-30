import { rejectSecretFields } from './compliance';
import { isCorePlatform } from './platforms';

export interface HandoffAsset {
  url?: string;
  filename: string;
  mimeType: string;
  localPath?: string;
}

export interface DesktopHandoffPayload {
  version: 1;
  origin: string;
  platform: string;
  title: string;
  body: string;
  tags: string;
  hashtags: string[];
  cover: HandoffAsset | null;
  images: HandoffAsset[];
  video: HandoffAsset | null;
  accountId?: string;
  taskId?: string;
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asset(raw: unknown, fallbackName: string, fallbackMime: string): HandoffAsset | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const url = raw.trim();
    if (!url) return null;
    return { url, filename: fallbackName, mimeType: fallbackMime };
  }
  if (typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const url = asText(item.url || item.src || item.coverUrl || item.videoUrl);
  const localPath = asText(item.localPath || item.path);
  if (!url && !localPath) return null;
  return {
    url: url || undefined,
    localPath: localPath || undefined,
    filename: asText(item.filename || item.name) || fallbackName,
    mimeType: asText(item.mimeType || item.mime || item.type) || fallbackMime,
  };
}

export function normalizeHandoff(raw: unknown): DesktopHandoffPayload {
  rejectSecretFields(raw);
  const payload = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const platform = asText(payload.platform);
  if (platform && !isCorePlatform(platform) && !['wechat_mp', 'baijiahao', 'weibo', 'kuaishou'].includes(platform)) {
    throw new Error('交接包里的平台暂不支持');
  }
  const hashtags = Array.isArray(payload.hashtags)
    ? payload.hashtags.map((item) => String(item || '').trim()).filter(Boolean)
    : asText(payload.tags)
      ? asText(payload.tags).split(/\s+/).filter(Boolean)
      : [];
  const images = Array.isArray(payload.images)
    ? payload.images.map((item, index) => asset(item, `配图-${index + 1}.png`, 'image/png')).filter((item): item is HandoffAsset => Boolean(item))
    : [];
  return {
    version: 1,
    origin: asText(payload.origin),
    platform,
    title: asText(payload.title),
    body: asText(payload.body),
    tags: hashtags.join(' ') || asText(payload.tags),
    hashtags,
    cover: asset(payload.cover || payload.coverUrl, '封面.png', 'image/png'),
    images,
    video: asset(payload.video || payload.videoUrl, '视频.mp4', 'video/mp4'),
    accountId: asText(payload.accountId) || undefined,
    taskId: asText(payload.taskId) || undefined,
  };
}

export const LOCAL_BRIDGE_PORT = 17831;
export const PROTOCOL_SCHEME = 'duoduanyan-helper';
