/**
 * ≤20 秒 AI 短视频价目。不列入任何会员档，与 AI 令牌 / 图片额度无关。
 * 支付仍是模拟：不发起真实扣款。
 */

export const VIDEO_MAX_DURATION_SECONDS = 20;
export const VIDEO_ALLOWED_DURATIONS = [6, 10, 15, 20] as const;
export type VideoDuration = (typeof VIDEO_ALLOWED_DURATIONS)[number];

export const VIDEO_DURATION_MESSAGE = '视频时长不能超过 20 秒';
export const VIDEO_MEMBERSHIP_NOTICE = '不列入会员，单独计费，单条最长 20 秒';
export const VIDEO_PAYMENT_NOTICE = '当前为模拟支付，未接入真实扣款';
export const VIDEO_AI_LABEL = '本视频由 AI 生成';

export interface VideoSku {
  sku: string;
  name: string;
  kind: 'single' | 'pack';
  seconds: number;
  priceCny: number;
  /** 单条成片时长。加油包为 null，表示总额度内每条仍不得超过 20 秒。 */
  durationSeconds: number | null;
  validDays: number | null;
}

export const VIDEO_SINGLE_CLIPS: VideoSku[] = [
  { sku: 'single_6s', name: '6 秒单条', kind: 'single', seconds: 6, priceCny: 3.9, durationSeconds: 6, validDays: null },
  { sku: 'single_10s', name: '10 秒单条', kind: 'single', seconds: 10, priceCny: 5.9, durationSeconds: 10, validDays: null },
  { sku: 'single_15s', name: '15 秒单条', kind: 'single', seconds: 15, priceCny: 8.9, durationSeconds: 15, validDays: null },
  { sku: 'single_20s', name: '20 秒单条', kind: 'single', seconds: 20, priceCny: 11.9, durationSeconds: 20, validDays: null },
];

export const VIDEO_CREDIT_PACKS: VideoSku[] = [
  { sku: 'pack_60s', name: '视频加油包 A', kind: 'pack', seconds: 60, priceCny: 29.9, durationSeconds: null, validDays: 90 },
  { sku: 'pack_200s', name: '视频加油包 B', kind: 'pack', seconds: 200, priceCny: 89, durationSeconds: null, validDays: 180 },
];

export const VIDEO_SKUS: VideoSku[] = [...VIDEO_SINGLE_CLIPS, ...VIDEO_CREDIT_PACKS];

export function findVideoSku(sku: string): VideoSku | undefined {
  return VIDEO_SKUS.find((item) => item.sku === sku);
}

/** 免费、专业版、团队版以及其余会员档都不赠送视频秒数。 */
export function membershipIncludedVideoSeconds(_planId?: string | null): number {
  return 0;
}

export function videoPricingCatalog() {
  return {
    includedInMembership: false as const,
    maxDurationSeconds: VIDEO_MAX_DURATION_SECONDS,
    allowedDurations: [...VIDEO_ALLOWED_DURATIONS],
    notice: VIDEO_MEMBERSHIP_NOTICE,
    paymentNotice: VIDEO_PAYMENT_NOTICE,
    aiGeneratedLabel: VIDEO_AI_LABEL,
    singleClips: VIDEO_SINGLE_CLIPS.map((item) => ({
      sku: item.sku,
      label: `${item.seconds} 秒 ¥${item.priceCny}`,
      durationSeconds: item.durationSeconds,
      priceCny: item.priceCny,
      seconds: item.seconds,
    })),
    creditPacks: VIDEO_CREDIT_PACKS.map((item) => ({
      sku: item.sku,
      name: item.name,
      seconds: item.seconds,
      priceCny: item.priceCny,
      validDays: item.validDays,
      perClipMaxSeconds: VIDEO_MAX_DURATION_SECONDS,
    })),
    aspectRatios: [
      { platforms: ['抖音', '视频号', '小红书'], ratio: '9:16' as const },
      { platforms: ['公众号', 'B站', '知乎'], ratio: '16:9' as const },
      { platforms: ['微博'], ratios: ['16:9', '9:16'] as const },
    ],
  };
}

export function parseDurationSeconds(value: unknown): VideoDuration | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isInteger(n)) return null;
  return (VIDEO_ALLOWED_DURATIONS as readonly number[]).includes(n) ? (n as VideoDuration) : null;
}

/** 单条标价，供确认文案使用。加油包不按条计价。 */
export function singleClipPrice(duration: VideoDuration): number {
  return VIDEO_SINGLE_CLIPS.find((item) => item.durationSeconds === duration)?.priceCny ?? 0;
}
