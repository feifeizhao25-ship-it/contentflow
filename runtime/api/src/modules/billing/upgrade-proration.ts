/** 国内套餐档位从低到高。升级只认严格更高档，或同档/更高档的月付改年付。 */
export const CN_PLAN_TIER_ORDER = ['free', 'creator', 'pro', 'team', 'enterprise'] as const;

export type ChinaPlanId = (typeof CN_PLAN_TIER_ORDER)[number];
export type BillingCycle = 'monthly' | 'yearly';

/** 微信 / 支付宝单笔最低 0.01 元。抵扣后实付不得低于这个数。 */
export const MIN_CHECKOUT_CNY = 0.01;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CurrentSubscriptionQuoteInput {
  plan: string;
  status: string;
  amount: number | string | { toString(): string };
  billingCycle: string;
  periodStart: Date | string | null | undefined;
  periodEnd: Date | string | null | undefined;
}

export interface UpgradeQuoteInput {
  current: CurrentSubscriptionQuoteInput | null;
  targetPlanId: string;
  targetBillingCycle: BillingCycle;
  targetPrice: number;
  now?: Date;
}

export interface UpgradeQuote {
  originalAmount: number;
  creditAmount: number;
  payableAmount: number;
  isUpgrade: boolean;
  remainingDays: number;
}

export function planTierRank(planId: string): number {
  return CN_PLAN_TIER_ORDER.indexOf(planId as ChinaPlanId);
}

/** 金额一律先换成整数分，避免 0.1 + 0.2 这类浮点误差。 */
export function toFen(amount: number): number {
  return Math.round((Number(amount) + Number.EPSILON) * 100);
}

export function fromFen(fen: number): number {
  return Math.round(fen) / 100;
}

export function roundCny(amount: number): number {
  return fromFen(toFen(amount));
}

export function moneyNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (value && typeof value === 'object' && 'toString' in value) {
    const parsed = Number(String(value));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function fullPriceQuote(targetPrice: number, remainingDays = 0): UpgradeQuote {
  const originalAmount = roundCny(targetPrice);
  return {
    originalAmount,
    creditAmount: 0,
    payableAmount: originalAmount,
    isUpgrade: false,
    remainingDays,
  };
}

/**
 * 计算升级应付金额。纯函数，不读库。
 *
 * 仅当当前订阅有效、已付款、周期未结束，且目标是更高档，
 * 或同档/更高档从月付改年付时，才按剩余时长抵扣。
 * 同档同周期续费、降级、免费升付费都不抵扣。
 */
export function quoteUpgrade(input: UpgradeQuoteInput): UpgradeQuote {
  const now = input.now ?? new Date();
  const targetPrice = roundCny(input.targetPrice);
  if (!(targetPrice > 0)) return fullPriceQuote(0);

  const current = input.current;
  if (!current || current.status !== 'active' || current.plan === 'free') {
    return fullPriceQuote(targetPrice);
  }

  const paidAmount = moneyNumber(current.amount);
  const periodStart = asDate(current.periodStart);
  const periodEnd = asDate(current.periodEnd);
  if (!(paidAmount > 0) || !periodStart || !periodEnd) {
    return fullPriceQuote(targetPrice);
  }

  const startMs = periodStart.getTime();
  const endMs = periodEnd.getTime();
  const nowMs = now.getTime();
  if (!(endMs > startMs) || !(endMs > nowMs)) {
    return fullPriceQuote(targetPrice);
  }

  const remainingDays = Math.max(0, Math.ceil((endMs - nowMs) / DAY_MS));
  const currentRank = planTierRank(current.plan);
  const targetRank = planTierRank(input.targetPlanId);
  if (currentRank < 1 || targetRank < 1) {
    return fullPriceQuote(targetPrice, remainingDays);
  }

  const samePlan = current.plan === input.targetPlanId;
  const sameCycle = current.billingCycle === input.targetBillingCycle;
  if (samePlan && sameCycle) {
    return fullPriceQuote(targetPrice, remainingDays);
  }

  const higherTier = targetRank > currentRank;
  const monthlyToYearly = current.billingCycle === 'monthly'
    && input.targetBillingCycle === 'yearly'
    && targetRank >= currentRank;
  if (!higherTier && !monthlyToYearly) {
    return fullPriceQuote(targetPrice, remainingDays);
  }

  const remainingRatio = Math.max(0, Math.min(1, (endMs - nowMs) / (endMs - startMs)));
  const currentFen = toFen(paidAmount);
  const targetFen = toFen(targetPrice);
  const minPayableFen = toFen(MIN_CHECKOUT_CNY);
  let creditFen = Math.round(currentFen * remainingRatio);
  const maxCreditFen = Math.max(0, targetFen - minPayableFen);
  if (creditFen > maxCreditFen) creditFen = maxCreditFen;
  if (creditFen < 0) creditFen = 0;

  return {
    originalAmount: fromFen(targetFen),
    creditAmount: fromFen(creditFen),
    payableAmount: fromFen(targetFen - creditFen),
    isUpgrade: true,
    remainingDays,
  };
}

export function snapshotQuote(snapshot: unknown): Pick<UpgradeQuote, 'originalAmount' | 'creditAmount' | 'payableAmount' | 'isUpgrade' | 'remainingDays'> | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const value = snapshot as Record<string, unknown>;
  if (value.originalAmount == null && value.creditAmount == null && value.payableAmount == null) return null;
  return {
    originalAmount: roundCny(moneyNumber(value.originalAmount)),
    creditAmount: roundCny(moneyNumber(value.creditAmount)),
    payableAmount: roundCny(moneyNumber(value.payableAmount)),
    isUpgrade: Boolean(value.isUpgrade),
    remainingDays: Math.max(0, Math.floor(moneyNumber(value.remainingDays))),
  };
}
