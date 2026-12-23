import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { evaluateDomesticRequest } from '../../common/domestic-request-compliance';
import type { VideoDuration } from './video-catalog';

const VERTICAL = new Set(['douyin', '抖音', 'xhs', '小红书', 'weixin', '视频号', 'channels', 'shipinhao']);
const HORIZONTAL = new Set(['wechat_mp', '公众号', 'wechat', 'bilibili', 'b站', '哔哩哔哩', 'zhihu', '知乎', 'toutiao', '头条号', '头条', 'baijiahao', '百家号']);
const EITHER = new Set(['weibo', '微博']);

export type AspectRatio = '9:16' | '16:9';

export function resolveVideoAspect(platform: string | undefined, requested: unknown): { aspect: AspectRatio } | { error: string } {
  const name = String(platform ?? '').trim().toLowerCase();
  const ask: AspectRatio | undefined = requested === '9:16' || requested === '16:9' ? requested : undefined;
  if (VERTICAL.has(name)) {
    if (ask && ask !== '9:16') return { error: '该平台只用 9:16 竖屏' };
    return { aspect: '9:16' };
  }
  if (HORIZONTAL.has(name)) {
    if (ask && ask !== '16:9') return { error: '该平台只用 16:9 横屏' };
    return { aspect: '16:9' };
  }
  if (EITHER.has(name)) {
    if (!ask) return { error: '微博请选择 16:9 或 9:16' };
    return { aspect: ask };
  }
  if (!ask) return { aspect: '9:16' };
  return { aspect: ask };
}

/**
 * 绝对化医疗功效和已有国内拦截规则，在调用 MiniMax 之前拦住。
 * 返回 null 表示可以继续。
 */
export function videoPromptBlock(prompt: unknown): string | null {
  const text = typeof prompt === 'string' ? prompt.trim() : '';
  if (!text) return '请填写视频描述';
  if (text.length > 1500) return '视频描述请控制在 1500 字以内';
  const request = evaluateDomesticRequest([text]);
  if (request.blocked) return '该描述涉及违法违规内容，不能生成视频，也没有扣减额度';
  const screened = evaluateDomesticContent(text);
  if (screened.level === 'violation' || screened.hits.some((hit) => hit.severity === 'block')) {
    return '描述没有通过内容安全检查，不能生成视频';
  }
  return null;
}

/**
 * 海螺 768P 公开转述价：6 秒 2 元、10 秒 4 元（待下次打开官方价目页复核，不作为对用户售价）。
 * 15 秒、20 秒没有公开单价，按 6 元、8 元作保守估计，只记入成本账。
 */
export function estimateVideoCostCny(duration: VideoDuration): number {
  if (duration === 6) return 2;
  if (duration === 10) return 4;
  if (duration === 15) return 6;
  return 8;
}

export function dailyVideoCapCny(env: Record<string, string | undefined>): number | null {
  const raw = String(env.VIDEO_DAILY_COST_CAP_CNY ?? '').trim();
  if (!raw) return null;
  const cap = Number(raw);
  if (!Number.isFinite(cap) || cap < 0) return null;
  return cap;
}

export function videoCapExceeded(spent: number, estimate: number, cap: number | null): boolean {
  if (cap === null) return false;
  return spent >= cap || spent + estimate > cap;
}

export interface CreditLot {
  id: string;
  tenantId: string;
  userId: string | null;
  orderId: string;
  sku: string;
  kind: 'single' | 'pack' | 'refund';
  secondsTotal: number;
  secondsLeft: number;
  priceCny: number;
  expiresAt: string | null;
  createdAt: string;
}

export interface SpendAllocation {
  lotId: string;
  seconds: number;
}

/** 先扣快过期的额度。秒数不够时原样退回，不改余额。 */
export function spendSeconds(lots: CreditLot[], seconds: number, now: Date): { lots: CreditLot[]; allocations: SpendAllocation[] } | null {
  const usable = lots
    .filter((lot) => lot.secondsLeft > 0 && (!lot.expiresAt || new Date(lot.expiresAt).getTime() > now.getTime()))
    .slice()
    .sort((a, b) => {
      if (a.expiresAt && b.expiresAt) return a.expiresAt.localeCompare(b.expiresAt) || a.createdAt.localeCompare(b.createdAt);
      if (a.expiresAt) return -1;
      if (b.expiresAt) return 1;
      return a.createdAt.localeCompare(b.createdAt);
    });
  const available = usable.reduce((sum, lot) => sum + lot.secondsLeft, 0);
  if (available < seconds) return null;
  let left = seconds;
  const taken = new Map<string, number>();
  for (const lot of usable) {
    if (left <= 0) break;
    const use = Math.min(lot.secondsLeft, left);
    taken.set(lot.id, use);
    left -= use;
  }
  return {
    allocations: [...taken.entries()].map(([lotId, used]) => ({ lotId, seconds: used })),
    lots: lots.map((lot) => (taken.has(lot.id) ? { ...lot, secondsLeft: lot.secondsLeft - (taken.get(lot.id) ?? 0) } : lot)),
  };
}

export function balanceSeconds(lots: CreditLot[], now: Date): number {
  return lots.reduce((sum, lot) => {
    if (lot.secondsLeft <= 0) return sum;
    if (lot.expiresAt && new Date(lot.expiresAt).getTime() <= now.getTime()) return sum;
    return sum + lot.secondsLeft;
  }, 0);
}
