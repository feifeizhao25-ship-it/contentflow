import { resolveTtsVoiceId } from './media-plan';

/**
 * 国内版 AI 封面与朗读：MiniMax（主人 2026-12-12 决定，t517u）。
 *
 * 接口以 MiniMax 官方文档为准（2026-12-12 打开核对）：
 *   文生图  POST https://api.minimax.cn/v1/image_generation   模型 image-01
 *          https://platform.minimaxi.com/docs/api-reference/image-generation-t2i
 *   语音合成 POST https://api.minimax.cn/v1/t2a_v2            模型 speech-2.8-hd / speech-2.8-turbo，非流式返回 hex 音频
 *          https://platform.minimaxi.com/docs/api-reference/speech-t2a-http
 * 单价见 model-pricing.ts（官方按量计费页 https://platform.minimaxi.com/docs/guides/pricing-paygo）。
 *
 * 环境变量（只读变量名，不写值）：
 *   国内密钥优先级：MINIMAX_CN_API_KEY → MINIMAX_API_KEY。两把都空视为未开通。
 *   国际密钥优先级：MINIMAX_INTL_API_KEY → MINIMAX_API_KEY。
 *   CN_IMAGE_PROVIDER      默认 minimax；设为 off 关闭
 *   CN_TTS_PROVIDER        默认 minimax；设为 off 关闭
 *   MINIMAX_IMAGE_MODEL    默认 image-01
 *   MINIMAX_TTS_MODEL      默认 speech-2.8-turbo
 *   MINIMAX_TTS_VOICE      默认 female-shaonv（音色是否合适属于「草稿，待主人定」）
 *   MINIMAX_API_BASE       默认 https://api.minimax.cn
 *
 * 国内封面优先级（AIService.generateImage）：
 *   1. MiniMax（上面的密钥已配置且 CN_IMAGE_PROVIDER 不是 off）
 *   2. 方舟 Seedream（ARK_API_KEY）
 *   3. 通义万相（DASHSCOPE_API_KEY / 已废弃别名 QWEN_API_KEY）
 */
export const MINIMAX_DEFAULT_BASE = 'https://api.minimax.cn';
export const MINIMAX_DEFAULT_IMAGE_MODEL = 'image-01';
export const MINIMAX_DEFAULT_TTS_MODEL = 'speech-2.8-turbo';
export const MINIMAX_DEFAULT_VOICE = 'female-shaonv';
/** 单次朗读最多字符数，避免一次合成过长文本超支。 */
export const MINIMAX_TTS_MAX_CHARS = 3000;

export interface MinimaxConfig {
  apiKey: string;
  base: string;
  imageEnabled: boolean;
  ttsEnabled: boolean;
  imageModel: string;
  ttsModel: string;
  voiceId: string;
}

/** 国内优先 MINIMAX_CN_API_KEY，国际优先 MINIMAX_INTL_API_KEY，最后才用共用的 MINIMAX_API_KEY。 */
export function resolveMinimaxApiKey(env: Record<string, string | undefined>): string {
  const v = (k: string) => String(env[k] ?? '').trim();
  const global = v('MARKET_REGION') === 'global';
  return (global ? v('MINIMAX_INTL_API_KEY') : v('MINIMAX_CN_API_KEY')) || v('MINIMAX_API_KEY');
}

export function resolveMinimaxConfig(env: Record<string, string | undefined>): MinimaxConfig {
  const v = (k: string) => String(env[k] ?? '').trim();
  const apiKey = resolveMinimaxApiKey(env);
  const on = (k: string) => (v(k).toLowerCase() || 'minimax') === 'minimax';
  return {
    apiKey,
    base: (v('MINIMAX_API_BASE') || MINIMAX_DEFAULT_BASE).replace(/\/+$/, ''),
    imageEnabled: Boolean(apiKey) && on('CN_IMAGE_PROVIDER'),
    ttsEnabled: Boolean(apiKey) && on('CN_TTS_PROVIDER'),
    imageModel: v('MINIMAX_IMAGE_MODEL') || MINIMAX_DEFAULT_IMAGE_MODEL,
    ttsModel: v('MINIMAX_TTS_MODEL') || MINIMAX_DEFAULT_TTS_MODEL,
    voiceId: resolveTtsVoiceId(env),
  };
}

const RATIO: Record<string, string> = { '1024x1024': '1:1', '1280x720': '16:9', '720x1280': '9:16', '1024x768': '4:3', '768x1024': '3:4', '1152x864': '4:3', '864x1152': '3:4', '940x400': '21:9' };

export function buildMinimaxImageBody(model: string, prompt: string, size?: string) {
  return {
    model,
    prompt: `为中文社交平台内容生成一张封面图，画面里不要出现文字：${prompt}`.slice(0, 1500),
    aspect_ratio: RATIO[String(size || '')] || '1:1',
    response_format: 'base64',
    n: 1,
    prompt_optimizer: false,
  };
}

/** 余额不足、鉴权失败等按 base_resp.status_code 区分，返回中文原因。 */
export class MinimaxError extends Error {
  constructor(message: string, readonly code: number | null, readonly insufficientBalance: boolean) { super(message); }
}

function checkBase(json: any) {
  const code = Number(json?.base_resp?.status_code);
  if (Number.isFinite(code) && code !== 0) {
    // 官方错误码：1008 余额不足；1004 鉴权失败；1026/1027 内容安全
    const insufficient = code === 1008;
    const reason = insufficient ? 'MiniMax 账户余额不足' : code === 1004 ? 'MiniMax 密钥无效' : (code === 1026 || code === 1027) ? '描述没有通过内容安全检查' : `MiniMax 返回错误 ${code}`;
    throw new MinimaxError(reason, code, insufficient);
  }
}

export function parseMinimaxImage(json: any): { mimeType: string; buffer: Buffer } {
  checkBase(json);
  const b64 = json?.data?.image_base64?.[0];
  if (typeof b64 !== 'string' || b64.length < 100) throw new MinimaxError('MiniMax 未返回图片', null, false);
  const buffer = Buffer.from(b64, 'base64');
  const mimeType = buffer[0] === 0x89 ? 'image/png' : buffer[0] === 0x52 ? 'image/webp' : 'image/jpeg';
  return { mimeType, buffer };
}

export function buildMinimaxTtsBody(model: string, voiceId: string, text: string) {
  return {
    model,
    text: text.slice(0, MINIMAX_TTS_MAX_CHARS),
    stream: false,
    output_format: 'hex',
    voice_setting: { voice_id: voiceId, speed: 1, vol: 1, pitch: 0 },
    audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
  };
}

export function parseMinimaxTts(json: any): { buffer: Buffer; characters: number; audioMs: number | null } {
  checkBase(json);
  const hex = json?.data?.audio;
  if (typeof hex !== 'string' || hex.length < 100 || !/^[0-9a-fA-F]+$/.test(hex)) throw new MinimaxError('MiniMax 未返回音频', null, false);
  const characters = Number(json?.extra_info?.usage_characters) || 0;
  const audioMs = Number(json?.extra_info?.audio_length);
  return { buffer: Buffer.from(hex, 'hex'), characters, audioMs: Number.isFinite(audioMs) ? audioMs : null };
}

async function post(cfg: MinimaxConfig, path: string, body: unknown, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`${cfg.base}${path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(120000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(body),
  });
  if (res.status === 402) throw new MinimaxError('MiniMax 账户余额不足', 402, true);
  if (!res.ok) throw new MinimaxError(`MiniMax 请求失败 HTTP ${res.status}`, res.status, false);
  return res.json();
}

export async function minimaxImage(cfg: MinimaxConfig, prompt: string, size?: string, fetchImpl?: typeof fetch) {
  return parseMinimaxImage(await post(cfg, '/v1/image_generation', buildMinimaxImageBody(cfg.imageModel, prompt, size), fetchImpl));
}

export async function minimaxTts(cfg: MinimaxConfig, text: string, fetchImpl?: typeof fetch) {
  return parseMinimaxTts(await post(cfg, '/v1/t2a_v2', buildMinimaxTtsBody(cfg.ttsModel, cfg.voiceId, text), fetchImpl));
}
