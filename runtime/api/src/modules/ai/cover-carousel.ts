import { imageQuotaNotice } from '../billing/cn-media-quota';
import {
  COVER_AI_MARK,
  LOCAL_COVER_NOTICE,
  generatePlatformImageSet,
  localPlatformCard,
  specForPlatform,
  type PlatformImage,
} from './platform-images';

export const CAROUSEL_LOCAL_NOTICE = '未配置生图模型密钥，已用本地排版生成金句轮播图，不占图片额度。每张都带「AI 生成」标注。';
export const CAROUSEL_LIVE_NOTICE = '出图已配置，每张会计入图片额度。金句轮播图均带「AI 生成」标注。';

/** 轮播 3 到 9 张。未配置出图时改走本地排版，不占额度；额度用完时与单张接口使用同一句提示。 */
export function planCoverCarousel(count: number, configured: boolean, quotaOk: boolean, imageLimit = 1):
  | { available: true; count: number; chargedImages: 0; localFallback: true; notice: typeof CAROUSEL_LOCAL_NOTICE }
  | { available: false; notice: string; chargedImages: 0 }
  | { available: true; count: number; chargedImages: number; localFallback: false; notice: typeof CAROUSEL_LIVE_NOTICE } {
  if (!configured) return { available: true, count, chargedImages: 0, localFallback: true, notice: CAROUSEL_LOCAL_NOTICE };
  if (!quotaOk) return { available: false, notice: imageQuotaNotice(imageLimit), chargedImages: 0 };
  return { available: true, count, chargedImages: count, localFallback: false, notice: CAROUSEL_LIVE_NOTICE };
}

export function splitQuoteLines(topic: string, script: string, count: number): string[] {
  const raw = [topic, script].filter(Boolean).join('\n');
  const parts = raw
    .split(/[\n。！？!?；;]+/)
    .map((part) => part.replace(/[A-Za-z]/g, '').replace(/\s+/g, '').trim())
    .filter((part) => [...part].some((ch) => /[\u3400-\u9fff0-9]/.test(ch)));
  const unique: string[] = [];
  for (const part of parts) {
    const clipped = [...part].slice(0, 18).join('');
    if (clipped && !unique.includes(clipped)) unique.push(clipped);
  }
  const seed = unique[0] || '内容金句';
  while (unique.length < count) unique.push(unique.length === 0 ? seed : `${seed}${unique.length + 1}`.replace(/[0-9]/g, (digit) => '零一二三四五六七八九'[Number(digit)]));
  return unique.slice(0, count);
}

export interface QuoteCarouselImage {
  index: number;
  quote: string;
  platform: string;
  platformName: string;
  aspectRatio: string;
  url: string;
  aiGeneratedLabel: string;
  source: 'minimax' | 'local';
}

export async function generateQuoteCarousel(input: {
  count: number;
  topic: string;
  script?: string;
  platform?: string;
  quotes?: string[];
  configured: boolean;
  quotaOk: boolean;
  imageLimit?: number;
  env?: Record<string, string | undefined>;
  tenantId?: string;
  prisma?: { costLedger?: { findMany?: (args: unknown) => Promise<Array<{ cost_est_cny?: number }>>; create?: (args: unknown) => Promise<unknown> } };
  fetchImpl?: typeof fetch;
}): Promise<{
  available: boolean;
  notice: string;
  chargedImages: number;
  localFallback: boolean;
  images: QuoteCarouselImage[];
}> {
  const plan = planCoverCarousel(input.count, input.configured, input.quotaOk, input.imageLimit ?? 1);
  if (!plan.available) {
    return { available: false, notice: plan.notice, chargedImages: 0, localFallback: false, images: [] };
  }
  const spec = specForPlatform(input.platform || 'xhs') ?? specForPlatform('xhs')!;
  const quotes = (input.quotes ?? []).map((item) => String(item || '').trim()).filter(Boolean);
  const lines = (quotes.length ? quotes : splitQuoteLines(input.topic, input.script || '', input.count)).slice(0, input.count);
  while (lines.length < input.count) lines.push(lines[lines.length - 1] || '内容金句');

  if (plan.localFallback) {
    const images = lines.map((quote, index) => ({
      index: index + 1,
      quote,
      platform: spec.id,
      platformName: spec.name,
      aspectRatio: spec.aspectRatio,
      url: localPlatformCard(spec, quote),
      aiGeneratedLabel: COVER_AI_MARK,
      source: 'local' as const,
    }));
    return { available: true, notice: CAROUSEL_LOCAL_NOTICE, chargedImages: 0, localFallback: true, images };
  }

  const generated = await generatePlatformImageSet({
    topic: lines[0],
    script: input.script,
    platforms: [spec.id],
    env: input.env,
    tenantId: input.tenantId,
    prisma: input.prisma,
    fetchImpl: input.fetchImpl,
  });
  const first = generated.images[0];
  const images: QuoteCarouselImage[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const quote = lines[index];
    if (index === 0 && first?.url) {
      images.push(toQuoteImage(first, quote, index));
      continue;
    }
    const next = await generatePlatformImageSet({
      topic: quote,
      script: input.script,
      platforms: [spec.id],
      env: input.env,
      tenantId: input.tenantId,
      prisma: input.prisma,
      fetchImpl: input.fetchImpl,
    });
    const image = next.images[0];
    if (image?.url) images.push(toQuoteImage(image, quote, index));
    else {
      images.push({
        index: index + 1,
        quote,
        platform: spec.id,
        platformName: spec.name,
        aspectRatio: spec.aspectRatio,
        url: localPlatformCard(spec, quote),
        aiGeneratedLabel: COVER_AI_MARK,
        source: 'local',
      });
    }
  }
  const localFallback = images.some((image) => image.source === 'local');
  return {
    available: images.length > 0,
    notice: localFallback ? LOCAL_COVER_NOTICE : CAROUSEL_LIVE_NOTICE,
    chargedImages: images.filter((image) => image.source === 'minimax').length,
    localFallback,
    images,
  };
}

function toQuoteImage(image: PlatformImage, quote: string, index: number): QuoteCarouselImage {
  return {
    index: index + 1,
    quote,
    platform: image.platform,
    platformName: image.platformName,
    aspectRatio: image.aspectRatio,
    url: image.url,
    aiGeneratedLabel: COVER_AI_MARK,
    source: image.source,
  };
}
