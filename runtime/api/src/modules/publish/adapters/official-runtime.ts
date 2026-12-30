/**
 * 国内官方发布通道的共用运行时：读环境变量、判定渠道模式、拉取素材、北京时间。
 * 密钥只从环境变量读取，不写进仓库，也不回传给前端。
 */
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export type OfficialChannelMode = 'official_api_ready' | 'official_api_unconfigured' | 'browser_helper';

export const OFFICIAL_MODE_LABEL: Record<OfficialChannelMode, string> = {
  official_api_ready: '官方 API 已接通',
  official_api_unconfigured: '官方 API 待配置凭证',
  browser_helper: '浏览器助手合规填单',
};

export interface OfficialAdapterDeps {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  readFile?: (filePath: string) => Promise<Buffer>;
  counters?: Map<string, number>;
}

export function trimEnv(env: NodeJS.ProcessEnv, key: string): string {
  return String(env[key] ?? '').trim();
}

export function bilibiliCredentials(env: NodeJS.ProcessEnv = process.env): { clientId: string; clientSecret: string; redirectUri: string } | null {
  const clientId = trimEnv(env, 'BILIBILI_CLIENT_ID');
  const clientSecret = trimEnv(env, 'BILIBILI_CLIENT_SECRET');
  const redirectUri = trimEnv(env, 'BILIBILI_REDIRECT_URI');
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri };
}

export function kuaishouCredentials(env: NodeJS.ProcessEnv = process.env): { appId: string; appSecret: string; redirectUri: string } | null {
  const appId = trimEnv(env, 'KUAISHOU_APP_ID');
  const appSecret = trimEnv(env, 'KUAISHOU_APP_SECRET');
  const redirectUri = trimEnv(env, 'KUAISHOU_REDIRECT_URI');
  if (!appId || !appSecret) return null;
  return { appId, appSecret, redirectUri };
}

export function baijiahaoCredentials(env: NodeJS.ProcessEnv = process.env): { appId: string; appToken: string; originUrl: string } | null {
  const appId = trimEnv(env, 'BAIJIAHAO_APP_ID');
  const appToken = trimEnv(env, 'BAIJIAHAO_APP_TOKEN');
  const originUrl = trimEnv(env, 'BAIJIAHAO_ORIGIN_URL');
  if (!appId || !appToken) return null;
  return { appId, appToken, originUrl };
}

export function officialChannelMode(platform: string, env: NodeJS.ProcessEnv = process.env): OfficialChannelMode {
  if (platform === 'bilibili') return bilibiliCredentials(env) ? 'official_api_ready' : 'official_api_unconfigured';
  if (platform === 'kuaishou') return kuaishouCredentials(env) ? 'official_api_ready' : 'official_api_unconfigured';
  if (platform === 'baijiahao') return baijiahaoCredentials(env) ? 'official_api_ready' : 'official_api_unconfigured';
  return 'browser_helper';
}

export function officialChannelStatus(env: NodeJS.ProcessEnv = process.env) {
  const platforms = ['bilibili', 'kuaishou', 'baijiahao', 'douyin', 'xhs', 'weixin', 'weibo', 'zhihu', 'toutiao'] as const;
  const channels = platforms.map((platform) => {
    const mode = officialChannelMode(platform, env);
    return {
      platform,
      mode,
      label: OFFICIAL_MODE_LABEL[mode],
      hint: channelHint(platform, mode),
    };
  });
  return { channels };
}

function channelHint(platform: string, mode: OfficialChannelMode): string {
  if (mode === 'official_api_ready') {
    if (platform === 'bilibili') return '已配置开放平台应用，投稿走官方接口。短剧、漫剧等需专项备案的内容请先完成备案。';
    if (platform === 'kuaishou') return '已配置企业开放平台应用，视频发布走官方接口。发布前会检查导流文案。';
    if (platform === 'baijiahao') return '已配置百家号应用凭证，图文走官方推送。纯视频请改用多端燕浏览器助手。';
  }
  if (mode === 'official_api_unconfigured') {
    if (platform === 'bilibili') return '尚未配齐开放平台应用编号与密钥。配好之前不能走官方投稿，请先用多端燕浏览器助手在创作中心填单，由你亲自投稿。';
    if (platform === 'kuaishou') return '尚未配齐企业开放平台应用编号与密钥。配好之前不能走官方发布，请先用多端燕浏览器助手在创作者页填单，由你亲自发布。';
    if (platform === 'baijiahao') return '尚未配齐百家号应用编号与授权密钥。配好之前不能走官方图文推送，请先用多端燕浏览器助手在百家号后台填单。';
  }
  return '该平台目前走多端燕浏览器助手合规填单：助手只填入素材，由你亲自点击发布。';
}

export function beijingParts(now: Date): { day: string; hour: number; minute: number } {
  const text = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  const [day, time] = text.split(', ');
  const [hour, minute] = (time || '00:00').split(':').map((part) => Number(part));
  return { day: day || text.slice(0, 10), hour: hour === 24 ? 0 : hour, minute };
}

export function intEnv(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = trimEnv(env, key);
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

export function md5Hex(input: string | Buffer): string {
  return createHash('md5').update(input).digest('hex');
}

export function randomNonce(): string {
  return randomBytes(16).toString('hex');
}

const VIDEO_EXT = /\.(mp4|mov|mkv|avi|flv|webm|m4v)(\?|$)/i;

export function looksLikeVideoUrl(url: string): boolean {
  return VIDEO_EXT.test(url);
}

export async function loadMediaBytes(
  source: string,
  deps: OfficialAdapterDeps = {},
): Promise<Buffer> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const readFile = deps.readFile ?? ((filePath: string) => fs.promises.readFile(filePath));
  const text = String(source || '').trim();
  if (!text) throw new Error('缺少素材地址');
  if (text.startsWith('https://')) {
    const response = await fetchImpl(text);
    if (!response.ok) throw new Error('素材下载失败');
    return Buffer.from(await response.arrayBuffer());
  }
  if (text.startsWith('http://')) throw new Error('素材地址必须使用加密传输');
  const resolved = path.resolve(text);
  const allowedRoots = [
    process.env.VIDEO_STORE_DIR,
    process.env.MEDIA_STORE_DIR,
    process.env.IMAGE_STORE_DIR,
    process.env.MATERIAL_STORE_DIR,
    path.resolve('./data'),
  ].filter(Boolean).map((item) => path.resolve(String(item)));
  if (!allowedRoots.some((root) => resolved === root || resolved.startsWith(root + path.sep))) {
    throw new Error('素材路径不在允许的存储目录内');
  }
  return readFile(resolved);
}

export function asAdapterResult<T>(result: { ok: boolean }): { ok: boolean; data?: T; errorCode?: string; errorMessage?: string; retryable?: boolean; humanMessage?: string } {
  return result as { ok: boolean; data?: T; errorCode?: string; errorMessage?: string; retryable?: boolean; humanMessage?: string };
}

export function filenameFromUrl(url: string, fallback: string): string {
  try {
    const name = path.basename(new URL(url, 'https://local.invalid').pathname);
    return name && name !== '/' ? name : fallback;
  } catch {
    return fallback;
  }
}
