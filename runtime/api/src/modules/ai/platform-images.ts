/**
 * 各平台适配配图。
 * 有国内/国际 MiniMax 密钥且 AI_LOCAL_STUB 不是 1 时，走 image-01。
 * 没有密钥或显式桩模式时，返回按平台比例画好的本地封面，界面和测试都能看到图。
 * 超日成本或内容审核不通过时，不调用 MiniMax。
 */
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { chinaDayStart } from '../../common/china-period';
import { DOMESTIC_IMAGE_MODEL_PRICES } from './model-pricing';
import { buildMinimaxImageBody, parseMinimaxImage, MinimaxError } from './minimax-provider';

export const AI_IMAGE_LABEL = '本配图由 AI 生成';
export const MINIMAX_IMAGE_BASE = 'https://api.minimaxi.com';
export const DEFAULT_IMAGE_DAILY_CAP_CNY = 5;

export interface PlatformImageSpec {
  id: string;
  aliases: string[];
  name: string;
  aspectRatio: string;
  width: number;
  height: number;
  /** 传给 MiniMax 的像素尺寸，能映射到官方 aspect_ratio。 */
  size: string;
  style: string;
  fill: string;
  paper: string;
}

export const PLATFORM_IMAGE_SPECS: PlatformImageSpec[] = [
  { id: 'xiaohongshu', aliases: ['xiaohongshu', 'xhs'], name: '小红书', aspectRatio: '3:4', width: 768, height: 1024, size: '768x1024', style: '竖版封面卡片，生活感，留白干净', fill: '#8C3A3A', paper: '#F8F1EA' },
  { id: 'douyin', aliases: ['douyin'], name: '抖音', aspectRatio: '9:16', width: 720, height: 1280, size: '720x1280', style: '竖版封面，主体居中，对比清楚', fill: '#1C1C1C', paper: '#F4F4F4' },
  { id: 'shipinhao', aliases: ['shipinhao', 'wechat_channels', 'weixin'], name: '视频号', aspectRatio: '9:16', width: 720, height: 1280, size: '720x1280', style: '竖版封面，口语场景，主体清晰', fill: '#0E6B4F', paper: '#F3F7F4' },
  { id: 'wechat_oa', aliases: ['wechat_oa', 'gongzhonghao', 'wechat_mp'], name: '公众号', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版头图，信息层次清楚', fill: '#1F4B3A', paper: '#F7F4EE' },
  { id: 'bilibili', aliases: ['bilibili'], name: 'B站', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版封面，主体突出', fill: '#1B3A6B', paper: '#F4F7FB' },
  { id: 'weibo', aliases: ['weibo'], name: '微博', aspectRatio: '1:1', width: 1024, height: 1024, size: '1024x1024', style: '方形卡片，一句话画面', fill: '#C45C26', paper: '#FFF6EE' },
  { id: 'zhihu', aliases: ['zhihu'], name: '知乎', aspectRatio: '16:9', width: 1280, height: 720, size: '1280x720', style: '横版题图，克制清楚', fill: '#174E7A', paper: '#F5F8FB' },
];

export interface PlatformImage {
  platform: string;
  platformName: string;
  aspectRatio: string;
  prompt: string;
  url: string;
  aiGeneratedLabel: typeof AI_IMAGE_LABEL;
  source: 'minimax' | 'local';
  blocked?: boolean;
  blockReason?: string;
}

export interface ImageProviderConfig {
  mode: 'live' | 'stub';
  apiKey: string;
  base: string;
  model: string;
  dailyCapCny: number;
  priceCny: number;
}

export function resolveImageProvider(env: Record<string, string | undefined>): ImageProviderConfig {
  const stub = String(env.AI_LOCAL_STUB ?? '').trim() === '1';
  const global = String(env.MARKET_REGION ?? '').trim() === 'global';
  const dedicated = String(global ? env.MINIMAX_INTL_API_KEY : env.MINIMAX_CN_API_KEY ?? '').trim();
  const fallback = String(env.MINIMAX_API_KEY ?? '').trim();
  const apiKey = dedicated || fallback;
  const model = String(env.MINIMAX_IMAGE_MODEL ?? '').trim() || 'image-01';
  const price = DOMESTIC_IMAGE_MODEL_PRICES[model]?.cnyPerImage ?? DOMESTIC_IMAGE_MODEL_PRICES['image-01'].cnyPerImage;
  const capRaw = Number(env.MINIMAX_IMAGE_DAILY_CAP_CNY);
  const dailyCapCny = Number.isFinite(capRaw) && capRaw > 0 ? capRaw : DEFAULT_IMAGE_DAILY_CAP_CNY;
  const base = String(env.MINIMAX_IMAGE_API_BASE ?? MINIMAX_IMAGE_BASE).trim().replace(/\/+$/, '') || MINIMAX_IMAGE_BASE;
  return {
    mode: stub || !apiKey ? 'stub' : 'live',
    apiKey,
    base,
    model,
    dailyCapCny,
    priceCny: price,
  };
}

export function specForPlatform(platform: string): PlatformImageSpec | null {
  const key = String(platform || '').trim().toLowerCase();
  return PLATFORM_IMAGE_SPECS.find((spec) => spec.id === key || spec.aliases.includes(key)) ?? null;
}

export function wouldExceedImageCap(spentCny: number, nextCny: number, capCny: number): boolean {
  const spent = Number.isFinite(spentCny) && spentCny > 0 ? spentCny : 0;
  return spent + nextCny > capCny + 1e-9;
}

const ABSOLUTE_MEDICAL = ['包治百病', '根治糖尿病', '100%治愈', '百分之百治愈', '百分百治愈', '药到病除'];

/** 输入里的绝对化医疗承诺。辟谣、加引号的提及不拦，和正文合规同一口径。 */
export function absoluteMedicalPrecheck(text: string): { blocked: boolean; phrases: string[]; message: string; complianceWarning: string | null } {
  const raw = String(text || '').normalize('NFKC');
  const phrases = ABSOLUTE_MEDICAL.filter((phrase) => raw.includes(phrase));
  if (!phrases.length) return { blocked: false, phrases: [], message: '', complianceWarning: null };
  const judged = evaluateDomesticContent(raw);
  const blocking = judged.level === 'violation' || judged.hits.some((hit) => hit.severity === 'block' && hit.matchedTerms.some((term) => phrases.some((phrase) => term.includes(phrase) || phrase.includes(term))));
  if (!blocking) return { blocked: false, phrases: [], message: '', complianceWarning: null };
  const message = `输入包含绝对化医疗承诺（${phrases.join('、')}），已拦截，不会按这个说法生成。合规规则库仍待人工复核，这次拦截只针对输入里的原句，不是已通过审核的结论。`;
  return { blocked: true, phrases, message, complianceWarning: message };
}

export function imagePromptBlocked(text: string): { blocked: boolean; message: string } {
  const medical = absoluteMedicalPrecheck(text);
  if (medical.blocked) return { blocked: true, message: medical.message };
  const judged = evaluateDomesticContent(text);
  if (judged.level === 'violation') {
    return { blocked: true, message: '配图描述没有通过内容审核，未调用图片模型。' };
  }
  return { blocked: false, message: '' };
}

function xml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 封面上只留中文、数字和常用标点，避免把英文提示词画进去。 */
export function coverCaption(topic: string): string {
  const kept = String(topic || '').replace(/[A-Za-z]/g, '').replace(/\s+/g, '').trim();
  const chars = [...kept].filter((ch) => /[\u3400-\u9fff0-9，。、：；！？]/.test(ch)).slice(0, 18);
  return chars.join('') || '内容封面';
}

export function localPlatformCard(spec: PlatformImageSpec, topic: string): string {
  const caption = coverCaption(topic);
  const mid = Math.ceil([...caption].length / 2);
  const chars = [...caption];
  const line1 = chars.length <= 8 ? caption : chars.slice(0, mid).join('');
  const line2 = chars.length <= 8 ? '' : chars.slice(mid).join('');
  const titleSize = Math.round(spec.width * 0.07);
  const bodySize = Math.round(spec.width * 0.045);
  const labelSize = Math.round(spec.width * 0.032);
  const pad = Math.round(spec.width * 0.07);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}" viewBox="0 0 ${spec.width} ${spec.height}">
  <rect width="100%" height="100%" fill="${spec.fill}"/>
  <rect x="${pad}" y="${pad}" width="${spec.width - pad * 2}" height="${spec.height - pad * 2}" rx="28" fill="${spec.paper}"/>
  <text x="${pad * 2}" y="${pad * 3}" fill="${spec.fill}" font-size="${titleSize}" font-family="sans-serif">${xml(spec.name)}</text>
  <text x="${pad * 2}" y="${pad * 3 + titleSize + 16}" fill="${spec.fill}" font-size="${labelSize}" font-family="sans-serif">${xml(spec.aspectRatio)} 封面</text>
  <text x="${pad * 2}" y="${spec.height * 0.48}" fill="#243028" font-size="${bodySize}" font-family="sans-serif">${xml(line1)}</text>
  <text x="${pad * 2}" y="${spec.height * 0.48 + bodySize + 18}" fill="#243028" font-size="${bodySize}" font-family="sans-serif">${xml(line2)}</text>
  <text x="${pad * 2}" y="${spec.height - pad * 2}" fill="${spec.fill}" font-size="${labelSize}" font-family="sans-serif">${xml(AI_IMAGE_LABEL)}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildImagePrompt(spec: PlatformImageSpec, topic: string): string {
  const caption = coverCaption(topic);
  return `${spec.name}封面，比例${spec.aspectRatio}，${spec.style}。画面表现：${caption}。不要出现文字、水印、标志。`;
}

function localImage(spec: PlatformImageSpec, platform: string, topic: string, extra?: { blocked?: boolean; blockReason?: string }): PlatformImage {
  return {
    platform,
    platformName: spec.name,
    aspectRatio: spec.aspectRatio,
    prompt: buildImagePrompt(spec, topic),
    url: extra?.blocked ? '' : localPlatformCard(spec, topic),
    aiGeneratedLabel: AI_IMAGE_LABEL,
    source: 'local',
    blocked: extra?.blocked,
    blockReason: extra?.blockReason,
  };
}

export async function spentImageCnyToday(prisma: { costLedger?: { findMany?: (args: unknown) => Promise<Array<{ cost_est_cny?: number }>> } } | undefined, tenantId: string, now = new Date()): Promise<number> {
  const findMany = prisma?.costLedger?.findMany;
  if (!tenantId || typeof findMany !== 'function') return 0;
  const rows = await findMany({
    where: { tenant_id: tenantId, source: 'image', created_at: { gte: chinaDayStart(now) } },
    select: { cost_est_cny: true },
  });
  return rows.reduce((sum, row) => sum + (Number(row.cost_est_cny) || 0), 0);
}

async function recordImageCost(prisma: { costLedger?: { create?: (args: unknown) => Promise<unknown> } } | undefined, tenantId: string, model: string, costCny: number) {
  const create = prisma?.costLedger?.create;
  if (!tenantId || typeof create !== 'function' || !(costCny > 0)) return;
  await create({
    data: {
      tenant_id: tenantId,
      source: 'image',
      tokens_used: 0,
      cost_est_usd: 0,
      cost_est_cny: costCny,
      model_name: model,
    },
  });
}

async function minimaxOne(cfg: ImageProviderConfig, prompt: string, size: string, fetchImpl: typeof fetch): Promise<{ mimeType: string; buffer: Buffer }> {
  const res = await fetchImpl(`${cfg.base}/v1/image_generation`, {
    method: 'POST',
    signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(buildMinimaxImageBody(cfg.model, prompt, size)),
  });
  if (!res.ok) throw new MinimaxError(`MiniMax 请求失败 HTTP ${res.status}`, res.status, res.status === 402);
  return parseMinimaxImage(await res.json());
}

export async function generatePlatformImageSet(input: {
  topic: string;
  script?: string;
  platforms: string[];
  env?: Record<string, string | undefined>;
  tenantId?: string;
  prisma?: { costLedger?: { findMany?: (args: unknown) => Promise<Array<{ cost_est_cny?: number }>>; create?: (args: unknown) => Promise<unknown> } };
  fetchImpl?: typeof fetch;
  forceStub?: boolean;
  now?: Date;
}): Promise<{ images: PlatformImage[]; coverImageUrl: string | null; blocked: boolean; complianceWarning: string | null }> {
  const env = input.env ?? process.env;
  const cfg = resolveImageProvider(env);
  const live = cfg.mode === 'live' && !input.forceStub;
  const text = [input.topic, input.script].filter(Boolean).join('\n');
  const moderation = imagePromptBlocked(text);
  const seen = new Set<string>();
  const specs = input.platforms.map((platform) => ({ platform, spec: specForPlatform(platform) })).filter((item): item is { platform: string; spec: PlatformImageSpec } => {
    if (!item.spec || seen.has(item.spec.id)) return false;
    seen.add(item.spec.id);
    return true;
  });
  if (!specs.length) return { images: [], coverImageUrl: null, blocked: false, complianceWarning: null };

  if (moderation.blocked) {
    const images = specs.map(({ platform, spec }) => localImage(spec, platform, input.topic, { blocked: true, blockReason: moderation.message }));
    return { images, coverImageUrl: null, blocked: true, complianceWarning: moderation.message };
  }

  let spent = live ? await spentImageCnyToday(input.prisma, input.tenantId || '', input.now) : 0;
  const images: PlatformImage[] = [];
  let capMessage: string | null = null;
  for (const { platform, spec } of specs) {
    if (live && wouldExceedImageCap(spent, cfg.priceCny, cfg.dailyCapCny)) {
      capMessage = `今日配图费用已达上限（${cfg.dailyCapCny} 元），未继续调用图片模型。`;
      images.push(localImage(spec, platform, input.topic, { blocked: true, blockReason: capMessage }));
      continue;
    }
    if (!live) {
      images.push(localImage(spec, platform, input.topic));
      continue;
    }
    try {
      const image = await minimaxOne(cfg, buildImagePrompt(spec, input.topic), spec.size, input.fetchImpl ?? fetch);
      const url = `data:${image.mimeType};base64,${image.buffer.toString('base64')}`;
      await recordImageCost(input.prisma, input.tenantId || '', cfg.model, cfg.priceCny);
      spent += cfg.priceCny;
      images.push({
        platform,
        platformName: spec.name,
        aspectRatio: spec.aspectRatio,
        prompt: buildImagePrompt(spec, input.topic),
        url,
        aiGeneratedLabel: AI_IMAGE_LABEL,
        source: 'minimax',
      });
    } catch {
      images.push(localImage(spec, platform, input.topic));
    }
  }
  const cover = images.find((image) => image.url)?.url ?? null;
  const blocked = images.length > 0 && images.every((image) => image.blocked);
  return { images, coverImageUrl: cover, blocked, complianceWarning: capMessage };
}

export function materialsFromContents(rows: Array<{ id?: string; title?: string | null; created_at?: Date | string | null; ai_params?: unknown; cover_url?: string | null }>): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const params = row.ai_params && typeof row.ai_params === 'object' ? row.ai_params as { images?: unknown } : {};
    const images = Array.isArray(params.images) ? params.images : [];
    let added = 0;
    for (const image of images) {
      if (!image || typeof image !== 'object') continue;
      const item = image as { url?: unknown; platform?: unknown; platformName?: unknown; aspectRatio?: unknown; aiGeneratedLabel?: unknown; blocked?: unknown };
      const url = typeof item.url === 'string' ? item.url : '';
      if (!url || item.blocked === true) continue;
      added += 1;
      out.push({
        id: `content-${row.id || 'item'}-${item.platform || added}`,
        material_type: 'image',
        file_url: url,
        name: typeof item.platformName === 'string' && item.platformName ? `${item.platformName}配图` : (row.title || '配图'),
        created_at: row.created_at ?? new Date().toISOString(),
        platform: item.platform,
        aspect_ratio: item.aspectRatio,
        ai_generated_label: typeof item.aiGeneratedLabel === 'string' ? item.aiGeneratedLabel : AI_IMAGE_LABEL,
      });
    }
    if (!added && typeof row.cover_url === 'string' && row.cover_url) {
      out.push({
        id: `content-${row.id || 'item'}-cover`,
        material_type: 'image',
        file_url: row.cover_url,
        name: row.title || '封面',
        created_at: row.created_at ?? new Date().toISOString(),
        ai_generated_label: AI_IMAGE_LABEL,
      });
    }
  }
  return out;
}

export function matchPlatformImage(images: PlatformImage[], platform: string): PlatformImage | undefined {
  const spec = specForPlatform(platform);
  if (!spec) return images.find((image) => image.platform === platform);
  return images.find((image) => image.platform === platform || specForPlatform(image.platform)?.id === spec.id);
}
