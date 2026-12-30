/**
 * 会员下单：浏览器只负责「请后端建单 → 带用户去付款 → 轮询后端确认开通」。
 *
 * - 订单号、金额、支付链接全部由后端（NestJS `POST /billing/orders`）按服务端套餐价格生成；
 *   浏览器不生成订单号、不传金额、不自行激活权益。
 * - 权益只在支付平台的签名回调到达后端后才变化；前端只轮询 `GET /billing/subscription` 看结果。
 * - 商户资料未配置时后端返回 503，这里把原因原样展示给用户，不假装成功。
 */

import { randomUuid } from './random-uuid';

export type PaymentMethod = 'wechat' | 'alipay';
export type BillingCycle = 'monthly' | 'yearly';
export type AlipayPayScene = 'page' | 'wap';

export interface CheckoutRequest {
  planId: string;
  billingCycle: BillingCycle;
  paymentMethod: PaymentMethod;
  payScene?: AlipayPayScene;
}

export interface PaymentChannelStatus {
  wechat: boolean;
  alipay: boolean;
  notice: string;
  alipayNotice: string;
}

export interface CheckoutOrder {
  orderNo: string;
  amount: number | null;
  originalAmount: number | null;
  creditAmount: number | null;
  isUpgrade: boolean;
  remainingDays: number;
  paymentMethod: PaymentMethod;
  paymentUrl: string | null;
}

export interface UpgradeQuote {
  planId: string;
  billingCycle: BillingCycle;
  originalAmount: number;
  creditAmount: number;
  payableAmount: number;
  isUpgrade: boolean;
  remainingDays: number;
}

export type CheckoutAction =
  | { kind: 'redirect'; url: string }
  | { kind: 'qrcode'; value: string }
  | { kind: 'duplicate' };

export interface SubscriptionSnapshot {
  plan: string;
  renewalDate: string | null;
  expired?: boolean;
}

export const CN_PLAN_TIER_ORDER = ['free', 'creator', 'pro', 'team', 'enterprise'] as const;

export function planTierRank(planId: string): number {
  return CN_PLAN_TIER_ORDER.indexOf(planId as (typeof CN_PLAN_TIER_ORDER)[number]);
}

export function formatExpiryDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function isActivePaidSnapshot(snapshot: SubscriptionSnapshot | null | undefined, now = Date.now()): boolean {
  if (!snapshot || snapshot.expired || !snapshot.plan || snapshot.plan === 'free') return false;
  if (!snapshot.renewalDate) return true;
  const end = Date.parse(snapshot.renewalDate);
  return Number.isFinite(end) && end > now;
}

export interface PlanCardState {
  buttonText: string;
  disabled: boolean;
  current: boolean;
  included: boolean;
  upgrading: boolean;
  renewing: boolean;
  badge: string | null;
}

/** 定价页套餐卡：当前套餐、已包含的低档、升级补差价，都按登录后的订阅快照决定。 */
export function planCardState(input: {
  planId: string;
  snapshot: SubscriptionSnapshot | null;
  quote?: Pick<UpgradeQuote, 'isUpgrade' | 'creditAmount'> | null;
  yearly: boolean;
  custom?: boolean;
  quotaUnconfirmed?: boolean;
  now?: number;
}): PlanCardState {
  const { planId, snapshot, quote, yearly } = input;
  if (planId === 'free') {
    return { buttonText: '免费使用', disabled: true, current: snapshot?.plan === 'free', included: false, upgrading: false, renewing: false, badge: snapshot?.plan === 'free' ? '当前套餐' : null };
  }
  if (planId === 'enterprise' || input.custom || input.quotaUnconfirmed) {
    return { buttonText: '联系顾问', disabled: true, current: false, included: false, upgrading: false, renewing: false, badge: null };
  }

  const active = isActivePaidSnapshot(snapshot, input.now);
  const currentRank = active ? planTierRank(snapshot!.plan) : -1;
  const targetRank = planTierRank(planId);
  const current = active && snapshot!.plan === planId;
  const included = active && targetRank >= 0 && currentRank > targetRank;
  const upgrading = Boolean(quote?.isUpgrade && (quote.creditAmount ?? 0) > 0);
  const expiry = formatExpiryDate(snapshot?.renewalDate);
  const badge = current ? (expiry ? `当前套餐 · 有效期至 ${expiry}` : '当前套餐') : null;

  if (included) {
    return { buttonText: '已包含在当前套餐', disabled: true, current: false, included: true, upgrading: false, renewing: false, badge: null };
  }
  if (upgrading) {
    return { buttonText: '升级补差价', disabled: false, current, included: false, upgrading: true, renewing: false, badge };
  }
  if (current) {
    return {
      buttonText: yearly ? '续费 1 年' : '续费 1 个月',
      disabled: false,
      current: true,
      included: false,
      upgrading: false,
      renewing: true,
      badge,
    };
  }
  return { buttonText: '立即开通', disabled: false, current: false, included: false, upgrading: false, renewing: false, badge: null };
}

export function checkoutModalTitle(planName: string, state: Pick<PlanCardState, 'upgrading' | 'renewing'>): string {
  if (state.upgrading) return `升级到${planName}`;
  if (state.renewing) return `续费${planName}`;
  return `开通${planName}`;
}

export class PaymentError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'PaymentError';
    this.status = status;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: FetchLike = (input, init) => fetch(input, init);

async function readEnvelope(response: Response): Promise<any> {
  let envelope: any = null;
  try {
    envelope = await response.json();
  } catch {
    envelope = null;
  }
  if (!response.ok) {
    const raw = envelope?.message ?? envelope?.error?.message ?? envelope?.data?.message;
    const text = Array.isArray(raw) ? raw.join('；') : typeof raw === 'string' ? raw : '';
    throw new PaymentError(text || explainStatus(response.status), response.status);
  }
  return envelope?.data ?? envelope;
}

export function explainStatus(status: number): string {
  if (status === 401) return '登录已过期，请重新登录后再购买';
  if (status === 403) return '只有工作区所有者或管理员可以购买会员';
  if (status === 409) return '该订单请求已提交过，请刷新页面后重试';
  if (status === 503) return '支付服务尚未开通，暂时无法下单';
  return '下单失败，请稍后重试';
}

/** 同一次「确认支付」只用一个幂等键：网络重试不会建出第二笔订单。 */
export function newIdempotencyKey(): string {
  return `cf-web-${randomUuid()}`;
}

export async function createCheckoutOrder(
  request: CheckoutRequest,
  idempotencyKey: string,
  fetchImpl: FetchLike = defaultFetch,
): Promise<CheckoutOrder> {
  const response = await fetchImpl('/api/v1/billing/orders', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
    body: JSON.stringify({
      planId: request.planId,
      billingCycle: request.billingCycle,
      paymentMethod: request.paymentMethod,
      ...(request.paymentMethod === 'alipay' && request.payScene ? { payScene: request.payScene } : {}),
    }),
  });
  const order = await readEnvelope(response);
  const orderNo = order?.order_no ?? order?.orderNo;
  if (typeof orderNo !== 'string' || !orderNo) throw new PaymentError('下单结果缺少订单号', 502);
  const amount = order?.amount == null ? null : Number(order.amount);
  const originalAmount = order?.originalAmount == null ? amount : Number(order.originalAmount);
  const creditAmount = order?.creditAmount == null ? 0 : Number(order.creditAmount);
  return {
    orderNo,
    amount: amount != null && Number.isFinite(amount) ? amount : null,
    originalAmount: originalAmount != null && Number.isFinite(originalAmount) ? originalAmount : null,
    creditAmount: creditAmount != null && Number.isFinite(creditAmount) ? creditAmount : 0,
    isUpgrade: Boolean(order?.isUpgrade),
    remainingDays: Number.isFinite(Number(order?.remainingDays)) ? Number(order.remainingDays) : 0,
    paymentMethod: request.paymentMethod,
    paymentUrl: typeof order?.paymentUrl === 'string' && order.paymentUrl ? order.paymentUrl : null,
  };
}

export function formatCny(amount: number): string {
  return amount.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** 付款弹窗里的升级补差价说明。金额以后端报价为准。 */
export function upgradePriceCopy(quote: Pick<UpgradeQuote, 'originalAmount' | 'creditAmount' | 'payableAmount'>): string {
  return `升级补差价：原价 ¥${formatCny(quote.originalAmount)}，抵扣当前套餐剩余 ¥${formatCny(quote.creditAmount)}，本次实付 ¥${formatCny(quote.payableAmount)}`;
}

export async function fetchUpgradeQuotes(
  billingCycle: BillingCycle,
  fetchImpl: FetchLike = defaultFetch,
): Promise<UpgradeQuote[]> {
  const response = await fetchImpl(`/api/v1/billing/upgrade-quotes?billingCycle=${billingCycle}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await readEnvelope(response);
  const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
  return quotes.map((item: any) => ({
    planId: String(item.planId ?? ''),
    billingCycle: item.billingCycle === 'yearly' ? 'yearly' : 'monthly',
    originalAmount: Number(item.originalAmount),
    creditAmount: Number(item.creditAmount),
    payableAmount: Number(item.payableAmount),
    isUpgrade: Boolean(item.isUpgrade),
    remainingDays: Number(item.remainingDays) || 0,
  })).filter((item: UpgradeQuote) => item.planId && Number.isFinite(item.payableAmount));
}

/**
 * 决定拿到订单后怎么让用户付款。
 * - 支付宝电脑网站支付：跳转到后端签好名的收银台地址（只接受 https）。
 * - 微信 Native 支付：把 `weixin://` 开头的 code_url 画成二维码，让用户用手机扫。
 * - 没有支付链接：同一幂等键的重复请求，后端返回的是已有订单（不再签发新链接）。
 */
export function checkoutAction(order: CheckoutOrder): CheckoutAction {
  const url = order.paymentUrl;
  if (!url) return { kind: 'duplicate' };
  if (order.paymentMethod === 'alipay') {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new PaymentError('支付宝收银台地址无效', 502);
    }
    if (parsed.protocol !== 'https:') throw new PaymentError('支付宝收银台地址必须是 HTTPS', 502);
    return { kind: 'redirect', url };
  }
  if (!url.startsWith('weixin://')) throw new PaymentError('微信支付二维码内容无效', 502);
  return { kind: 'qrcode', value: url };
}

export async function fetchSubscriptionSnapshot(fetchImpl: FetchLike = defaultFetch): Promise<SubscriptionSnapshot> {
  const response = await fetchImpl('/api/v1/billing/subscription', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await readEnvelope(response);
  return {
    plan: String(data?.plan ?? 'free'),
    renewalDate: data?.renewalDate ?? null,
    expired: Boolean(data?.expired),
  };
}

/** 开通或续费成功：套餐变成所购套餐，或（续费同一套餐时）到期日往后推。 */
export function isActivated(before: SubscriptionSnapshot, after: SubscriptionSnapshot, planId: string): boolean {
  if (after.plan !== planId) return false;
  if (before.plan !== planId) return true;
  const prev = before.renewalDate ? Date.parse(before.renewalDate) : 0;
  const next = after.renewalDate ? Date.parse(after.renewalDate) : 0;
  return next > prev;
}

export interface WaitOptions {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  orderNo?: string;
}

/** 轮询后端直到权益到账；超时或取消返回 false（用户可能还没扫码，或回调还在路上）。 */
export async function waitForActivation(
  before: SubscriptionSnapshot,
  planId: string,
  options: WaitOptions = {},
): Promise<boolean> {
  const interval = options.intervalMs ?? 3000;
  const now = options.now ?? Date.now;
  const deadline = now() + (options.timeoutMs ?? 10 * 60 * 1000);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  while (!options.signal?.aborted && now() < deadline) {
    await sleep(interval);
    if (options.signal?.aborted) return false;
    try {
      const current = await fetchSubscriptionSnapshot(options.fetchImpl);
      if (isActivated(before, current, planId)) return true;
      // 备案前 HTTP 预览可能收不到支付回调。有订单号时主动向支付平台核对，不必干等到超时。
      if (options.orderNo) {
        const status = await reconcileCheckoutOrder(options.orderNo, options.fetchImpl);
        if (status === 'paid') return true;
        if (status === 'closed') return false;
      }
    } catch (error) {
      if (error instanceof PaymentError && error.status === 401) throw error;
      // 其他网络抖动：继续等
    }
  }
  return false;
}

/** 手机浏览器走手机网站支付，电脑走电脑网站支付。 */
export function detectAlipayPayScene(userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''): AlipayPayScene {
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(userAgent) ? 'wap' : 'page';
}

export async function fetchPaymentStatus(fetchImpl: FetchLike = defaultFetch): Promise<PaymentChannelStatus> {
  const response = await fetchImpl('/api/v1/billing/payment-status', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await readEnvelope(response);
  return {
    wechat: Boolean(data?.wechat),
    alipay: Boolean(data?.alipay),
    notice: typeof data?.notice === 'string' ? data.notice : '',
    alipayNotice: typeof data?.alipayNotice === 'string' ? data.alipayNotice : '支付宝尚未开通。',
  };
}

/** 支付宝付款后会带着 out_trade_no 等参数回到 ALIPAY_RETURN_URL（应设为本站 /pricing）。 */
export function isAlipayReturn(params: { get(name: string): string | null }): boolean {
  const method = params.get('method') || '';
  return Boolean(params.get('out_trade_no'))
    && (method === 'alipay.trade.page.pay.return' || method === 'alipay.trade.wap.pay.return');
}

/** 主动查询仍由后端验签和开通权益，浏览器不能提交付款金额或付款状态。 */
export async function reconcileCheckoutOrder(orderNo: string, fetchImpl: FetchLike = defaultFetch): Promise<string> {
  const response = await fetchImpl('/api/v1/billing/orders/reconcile', {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ orderNo }),
  });
  const result = await readEnvelope(response);
  if (typeof result?.status !== 'string') throw new PaymentError('支付查询结果无效', 502);
  return result.status;
}
