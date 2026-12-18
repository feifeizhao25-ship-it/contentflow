import type { AspectRatio } from './video-rules';
import type { VideoDuration } from './video-catalog';

/** 国内视频密钥走 minimaxi.com；国际密钥走 minimax.io。路径与国内文档一致，可用 MINIMAX_VIDEO_API_BASE 覆盖。 */
export const MINIMAX_VIDEO_CN_BASE = 'https://api.minimaxi.com';
export const MINIMAX_VIDEO_INTL_BASE = 'https://api.minimax.io';
export const MINIMAX_VIDEO_MODEL = 'MiniMax-Hailuo-2.3';

export function videoMarketIntl(env: Record<string, string | undefined>): boolean {
  const market = String(env.MARKET_REGION ?? 'cn').trim().toLowerCase();
  return market === 'global' || market === 'intl' || market === 'international';
}

export function videoApiKey(env: Record<string, string | undefined>): string {
  const key = videoMarketIntl(env) ? env.MINIMAX_INTL_API_KEY : env.MINIMAX_CN_API_KEY;
  return String(key ?? '').trim();
}

export function videoApiBase(env: Record<string, string | undefined>): string {
  const override = String(env.MINIMAX_VIDEO_API_BASE ?? '').trim();
  if (override) return override.replace(/\/+$/, '');
  return videoMarketIntl(env) ? MINIMAX_VIDEO_INTL_BASE : MINIMAX_VIDEO_CN_BASE;
}

export function videoModelName(env: Record<string, string | undefined>): string {
  return String(env.MINIMAX_VIDEO_MODEL ?? '').trim() || MINIMAX_VIDEO_MODEL;
}

export type VideoEngineMode = 'stub' | 'minimax' | 'unconfigured';

/** 生产环境没有密钥就拒绝，不返回桩视频。开发与 CI 在没有密钥或打开 AI_LOCAL_STUB 时走桩。 */
export function videoEngineMode(env: Record<string, string | undefined>): VideoEngineMode {
  const production = String(env.NODE_ENV ?? '') === 'production';
  const stubFlag = String(env.AI_LOCAL_STUB ?? '') === '1' && !production;
  const key = videoApiKey(env);
  if (stubFlag || (!key && !production)) return 'stub';
  if (!key) return 'unconfigured';
  return 'minimax';
}

export function buildMinimaxVideoBody(model: string, prompt: string, duration: VideoDuration, aspect: AspectRatio) {
  const orientation = aspect === '9:16' ? '竖屏 9:16。' : '横屏 16:9。';
  return {
    model,
    prompt: `${orientation}${prompt}`.slice(0, 1500),
    duration,
    resolution: '768P',
    prompt_optimizer: false,
    aigc_watermark: true,
  };
}

export class MinimaxVideoError extends Error {
  constructor(message: string) {
    super(message);
  }
}

function assertBase(json: any) {
  const code = Number(json?.base_resp?.status_code);
  if (Number.isFinite(code) && code !== 0) {
    throw new MinimaxVideoError('视频服务暂时不可用，请稍后再试');
  }
}

export function parseVideoCreate(json: any): { taskId: string } {
  assertBase(json);
  const taskId = String(json?.task_id ?? '').trim();
  if (!taskId) throw new MinimaxVideoError('视频服务没有返回任务编号');
  return { taskId };
}

export function parseVideoQuery(json: any): { status: 'processing' | 'completed' | 'failed'; fileId: string | null } {
  assertBase(json);
  const status = String(json?.status ?? '');
  if (status === 'Fail') return { status: 'failed', fileId: null };
  if (status === 'Success') {
    const fileId = String(json?.file_id ?? '').trim();
    if (!fileId) throw new MinimaxVideoError('视频服务没有返回文件');
    return { status: 'completed', fileId };
  }
  return { status: 'processing', fileId: null };
}

export function parseFileUrl(json: any): string {
  assertBase(json);
  const url = String(json?.file?.download_url ?? '').trim();
  if (!/^https:\/\//i.test(url)) throw new MinimaxVideoError('视频服务没有返回可下载地址');
  return url;
}

async function requestJson(url: string, apiKey: string, init: RequestInit, fetchImpl: typeof fetch) {
  const res = await fetchImpl(url, {
    ...init,
    signal: AbortSignal.timeout(120000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new MinimaxVideoError('视频服务暂时不可用，请稍后再试');
  return res.json();
}

export async function createMinimaxVideo(opts: {
  env: Record<string, string | undefined>;
  prompt: string;
  duration: VideoDuration;
  aspect: AspectRatio;
  fetchImpl?: typeof fetch;
}): Promise<{ taskId: string }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = videoApiBase(opts.env);
  const body = buildMinimaxVideoBody(videoModelName(opts.env), opts.prompt, opts.duration, opts.aspect);
  const json = await requestJson(`${base}/v1/video_generation`, videoApiKey(opts.env), { method: 'POST', body: JSON.stringify(body) }, fetchImpl);
  return parseVideoCreate(json);
}

export async function queryMinimaxVideo(opts: {
  env: Record<string, string | undefined>;
  taskId: string;
  fetchImpl?: typeof fetch;
}): Promise<{ status: 'processing' | 'completed' | 'failed'; fileId: string | null; videoUrl?: string }> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = videoApiBase(opts.env);
  const key = videoApiKey(opts.env);
  const json = await requestJson(`${base}/v1/query/video_generation?task_id=${encodeURIComponent(opts.taskId)}`, key, { method: 'GET' }, fetchImpl);
  const parsed = parseVideoQuery(json);
  if (parsed.status !== 'completed' || !parsed.fileId) return parsed;
  const file = await requestJson(`${base}/v1/files/retrieve?file_id=${encodeURIComponent(parsed.fileId)}`, key, { method: 'GET' }, fetchImpl);
  return { status: 'completed', fileId: parsed.fileId, videoUrl: parseFileUrl(file) };
}
