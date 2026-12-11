/**
 * 国内版 AI 封面的「测试用」图片供应商（2026-12-11，主人同意用 OpenRouter 做真实测试）。
 *
 * 国内栈正式只用境内图片模型（通义万相 / 方舟 Seedream）。没有境内图片 key 时，测试环境可以
 * 显式打开这一条，用 OpenRouter 的图片模型真实出图，验证封面链路（出图 → 落盘 → 页面展示 → AI 标识）。
 *
 * 开关（只读环境变量名，不写值）：
 *   CN_IMAGE_TEST_PROVIDER=openrouter   打开；不填 = 关闭（默认）
 *   OPENROUTER_API_KEY                  OpenRouter 密钥（只在打开时读取）
 *   CN_IMAGE_TEST_MODEL                 模型，默认 google/gemini-3.1-flash-lite-image
 *
 * 边界：
 *   - NODE_ENV=production 时一律关闭，即使设置了开关。这是境外服务（数据出境），上线前必须由主人决定，
 *     不能靠漏配一个变量就进生产。
 *   - 有境内图片 key（QWEN/DashScope 或 Ark）时不走这条。
 */
export const CN_IMAGE_TEST_DEFAULT_MODEL = 'google/gemini-3.1-flash-lite-image';
export const OPENROUTER_IMAGE_URL = 'https://openrouter.ai/api/v1/chat/completions';

export interface CnImageTestConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
}

export function resolveCnImageTestProvider(env: Record<string, string | undefined>): CnImageTestConfig {
  const wanted = String(env.CN_IMAGE_TEST_PROVIDER ?? '').trim().toLowerCase() === 'openrouter';
  const production = String(env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
  const apiKey = wanted && !production ? String(env.OPENROUTER_API_KEY ?? '').trim() : '';
  const model = String(env.CN_IMAGE_TEST_MODEL ?? '').trim() || CN_IMAGE_TEST_DEFAULT_MODEL;
  return { enabled: Boolean(apiKey), apiKey, model };
}

const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/;

/** 从 OpenRouter 图片回复里取第一张图。只接受 data: 的 png/jpeg/webp，不跟随任何外链。 */
export function parseOpenRouterImage(json: any): { mimeType: string; buffer: Buffer } {
  const images = json?.choices?.[0]?.message?.images;
  const url = Array.isArray(images) ? images.map((i: any) => i?.image_url?.url).find((u: unknown) => typeof u === 'string') : undefined;
  const m = typeof url === 'string' ? url.match(DATA_URL) : null;
  if (!m) throw new Error('测试图片供应商未返回图片');
  const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length < 100) throw new Error('测试图片供应商返回的图片为空');
  return { mimeType: m[1], buffer };
}

/** OpenRouter 回复里的 usage.cost 是美元；换算按调用方传入的汇率，没有就返回 null（不编造金额）。 */
export function openRouterCostUsd(json: any): number | null {
  const cost = Number(json?.usage?.cost);
  return Number.isFinite(cost) && cost >= 0 ? cost : null;
}
