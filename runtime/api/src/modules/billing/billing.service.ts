import { createHash } from 'crypto';
import { queryPayment, closePayment, refundPayment } from './payment-reconciliation';
import { subscriptionPeriodEnd } from './subscription-period';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { CN_PLANS, LEGACY_CN_PLANS, CN_PLAN_VERSION, ChinaPlanDefinition } from './plans.constant';
import { appleProductFor } from './apple-iap-products';
import { alipayMerchantConfigured, createAlipayPagePay, createAlipayWapPay, resolveAlipayPayScene } from './alipay.adapter';
import { createWeChatNativePay } from './wechat-pay.adapter';
import {
  moneyNumber,
  quoteUpgrade,
  snapshotQuote,
  type UpgradeQuote,
} from './upgrade-proration';

export type BillingCycle = 'monthly' | 'yearly';
export type PaymentMethod = 'wechat' | 'alipay' | 'bank_transfer';
export type AlipayPayScene = 'page' | 'wap';

const PAYABLE_ORDER_STATES: string[] = ['pending'];

const ORDER_STATUS_TEXT: Record<string, string> = {
  pending: '待支付', paid: '已支付', refund_pending: '退款处理中', refunded: '已退款',
  closed: '已关闭', cancelled: '已取消', canceled: '已取消', failed: '支付失败', expired: '已过期',
};

/** 订单状态的中文说明。不把 pending、paid 这类内部码直接展示给国内用户。 */
export function orderStatusText(status: string): string {
  return ORDER_STATUS_TEXT[status] ?? '状态异常';
}

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrder(
    tenantId: string,
    input: { planId: string; billingCycle: BillingCycle; paymentMethod: PaymentMethod; payScene?: AlipayPayScene; userAgent?: string },
    idempotencyKey: string,
  ) {
    if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      throw new BadRequestException('Idempotency-Key 长度必须为 8 到 128 个字符');
    }
    if (!['monthly', 'yearly'].includes(input.billingCycle)) {
      throw new BadRequestException('billingCycle 只支持 monthly 或 yearly');
    }
    if (!['wechat', 'alipay', 'bank_transfer'].includes(input.paymentMethod)) {
      throw new BadRequestException('不支持的支付方式');
    }

    const plan = CN_PLANS.find((item) => item.id === input.planId);
    if (!plan || plan.id === 'free' || plan.custom) {
      throw new BadRequestException(input.planId === 'enterprise'
        ? '企业定制版需联系顾问签约开通，暂不支持在线直接下单'
        : '该套餐不能通过自助订单购买');
    }
    if (plan.quotaStatus === 'unconfirmed') {
      throw new BadRequestException('商务版额度尚未确认，不能在线开通。请使用「联系我们」。确认前不构成承诺。');
    }
    const originalAmount = input.billingCycle === 'yearly' ? plan.priceYearlyCny : plan.priceMonthlyCny;
    if (originalAmount == null || originalAmount <= 0) throw new BadRequestException('套餐价格未配置');

    const replay = (existing: any) => {
      const sameRequest = existing.plan_id === input.planId
        && existing.billing_cycle === input.billingCycle
        && existing.payment_method === input.paymentMethod;
      if (!sameRequest) throw new ConflictException('该幂等键已用于另一笔订单');
      if (existing.status === 'pending' && existing.payment_method !== 'bank_transfer' && !existing.payment_url) {
        throw new ConflictException('订单支付链接正在生成或需要核对，请勿重复购买');
      }
      return this.presentOrder(existing);
    };
    const where = { tenant_id: tenantId, idempotency_key: idempotencyKey };
    const existing = await this.prisma.paymentOrder.findFirst({ where });
    if (existing) return replay(existing);

    this.assertProviderReady(input.paymentMethod);
    const quote = await this.quoteForTenant(tenantId, plan.id, input.billingCycle, originalAmount);
    const amount = quote.payableAmount;
    const orderNo = `CF${Date.now()}${randomUUID().replace(/-/g, '').slice(0, 10)}`;
    let order;
    try {
      order = await this.prisma.paymentOrder.create({
        data: {
          tenant_id: tenantId,
          order_no: orderNo,
          idempotency_key: idempotencyKey,
          market: 'cn',
          plan_id: plan.id,
          billing_cycle: input.billingCycle,
          order_type: 'subscription',
          product_name: plan.name,
          plan_snapshot: {
            version: CN_PLAN_VERSION,
            ...plan,
            originalAmount: quote.originalAmount,
            creditAmount: quote.creditAmount,
            payableAmount: quote.payableAmount,
            isUpgrade: quote.isUpgrade,
            remainingDays: quote.remainingDays,
          },
          amount,
          currency: 'CNY',
          payment_method: input.paymentMethod,
          status: 'pending',
          payment_url: null,
        },
      });
    } catch (error) {
      // Only the winning insert may contact the provider. A unique-key loser
      // replays the persisted order rather than creating a second merchant order.
      if ((error as { code?: string }).code === 'P2002') {
        const winner = await this.prisma.paymentOrder.findFirst({ where });
        if (winner) return replay(winner);
      }
      throw error;
    }
    if (input.paymentMethod === 'bank_transfer') return this.presentOrder({ ...order, paymentUrl: null });
    try {
      const payment = input.paymentMethod === 'alipay'
        ? (resolveAlipayPayScene({ payScene: input.payScene, userAgent: input.userAgent }) === 'wap'
          ? createAlipayWapPay({ orderNo, amount, subject: plan.name })
          : createAlipayPagePay({ orderNo, amount, subject: plan.name }))
        : await createWeChatNativePay({ orderNo, amount, description: plan.name });
      // Keep the already committed order even if the provider or this write fails.
      // A later signed callback can still reconcile this exact merchant order.
      const saved = await this.prisma.paymentOrder.update({
        where: { order_no: orderNo }, data: { payment_url: payment.paymentUrl },
      });
      return this.presentOrder(saved);
    } catch {
      throw new ServiceUnavailableException('支付结果暂未确认，订单已保留，请核对该订单，勿重复购买');
    }
  }

  async quoteUpgradeForTenant(tenantId: string, planId: string, billingCycle: BillingCycle) {
    if (!['monthly', 'yearly'].includes(billingCycle)) {
      throw new BadRequestException('billingCycle 只支持 monthly 或 yearly');
    }
    const plan = CN_PLANS.find((item) => item.id === planId);
    if (!plan || plan.id === 'free' || plan.custom) {
      throw new BadRequestException(planId === 'enterprise'
        ? '企业定制版需联系顾问签约开通，暂不支持在线直接下单'
        : '该套餐不能通过自助订单购买');
    }
    const originalAmount = billingCycle === 'yearly' ? plan.priceYearlyCny : plan.priceMonthlyCny;
    if (originalAmount == null || originalAmount <= 0) throw new BadRequestException('套餐价格未配置');
    const quote = await this.quoteForTenant(tenantId, plan.id, billingCycle, originalAmount);
    return { planId: plan.id, billingCycle, ...quote };
  }

  async quoteUpgradesForTenant(tenantId: string, billingCycle: BillingCycle) {
    if (!['monthly', 'yearly'].includes(billingCycle)) {
      throw new BadRequestException('billingCycle 只支持 monthly 或 yearly');
    }
    const current = await this.currentQuoteInput(tenantId);
    const quotes = [];
    for (const plan of CN_PLANS) {
      if (plan.id === 'free' || plan.custom) continue;
      const originalAmount = billingCycle === 'yearly' ? plan.priceYearlyCny : plan.priceMonthlyCny;
      if (originalAmount == null || originalAmount <= 0) continue;
      quotes.push({
        planId: plan.id,
        billingCycle,
        ...quoteUpgrade({
          current,
          targetPlanId: plan.id,
          targetBillingCycle: billingCycle,
          targetPrice: originalAmount,
        }),
      });
    }
    return { billingCycle, quotes };
  }

  private async quoteForTenant(
    tenantId: string,
    planId: string,
    billingCycle: BillingCycle,
    targetPrice: number,
  ): Promise<UpgradeQuote> {
    return quoteUpgrade({
      current: await this.currentQuoteInput(tenantId),
      targetPlanId: planId,
      targetBillingCycle: billingCycle,
      targetPrice,
    });
  }

  private async currentQuoteInput(tenantId: string) {
    const subscription = await this.prisma.subscription.findUnique({ where: { tenant_id: tenantId } });
    if (!subscription) return null;
    return {
      plan: subscription.plan,
      status: subscription.status,
      amount: subscription.amount,
      billingCycle: subscription.billing_cycle,
      periodStart: subscription.current_period_start,
      periodEnd: subscription.current_period_end,
    };
  }

  private presentOrder(order: any) {
    const snapshot = snapshotQuote(order.plan_snapshot);
    const amount = moneyNumber(order.amount);
    const orderNo = order.order_no ?? order.orderNo ?? null;
    const paymentUrl = order.status === 'pending' ? order.payment_url ?? order.paymentUrl ?? null : null;
    return {
      ...order,
      amount,
      originalAmount: snapshot?.originalAmount ?? amount,
      creditAmount: snapshot?.creditAmount ?? 0,
      payableAmount: snapshot?.payableAmount ?? amount,
      isUpgrade: snapshot?.isUpgrade ?? false,
      remainingDays: snapshot?.remainingDays ?? 0,
      orderNo,
      order_no: orderNo,
      paymentUrl,
      payment_url: paymentUrl,
    };
  }

  private assertProviderReady(method: PaymentMethod) {
    if (method === 'bank_transfer') {
      if (!process.env.BANK_TRANSFER_ACCOUNT_NAME || !process.env.BANK_TRANSFER_ACCOUNT_NO) {
        throw new ServiceUnavailableException('对公收款账户尚未配置，未创建订单');
      }
      return;
    }
    if (method === 'wechat') {
      const configured = process.env.WECHAT_PAY_MCH_ID && process.env.WECHAT_PAY_APP_ID
        && process.env.WECHAT_PAY_PRIVATE_KEY && process.env.WECHAT_PAY_SERIAL_NO
        && process.env.WECHAT_PAY_API_V3_KEY && process.env.WECHAT_PAY_NOTIFY_URL
        && process.env.WECHAT_PAY_PLATFORM_PUBLIC_KEY && process.env.WECHAT_PAY_PLATFORM_SERIAL_NO;
      if (!configured) throw new ServiceUnavailableException('wechat 商户资料尚未配置，未创建订单');
      return;
    }
    if (!alipayMerchantConfigured()) {
      throw new ServiceUnavailableException('支付宝尚未开通，未创建订单');
    }
  }

  async requestCancellation(tenantId: string) {
    const subscription = await this.prisma.subscription.findUnique({ where: { tenant_id: tenantId } });
    if (!subscription || subscription.status !== 'active') {
      throw new BadRequestException('当前没有可取消的有效订阅');
    }
    return this.prisma.subscription.update({
      where: { tenant_id: tenantId },
      data: { cancel_at_period_end: true, cancelled_at: new Date() },
    });
  }

  async verifyAppleReceipt(tenantId: string, body: { receipt: string; productId: string; transactionId: string }) {
    const secret = process.env.APPLE_IAP_SHARED_SECRET;
    if (!secret) throw new ServiceUnavailableException('苹果内购共享密钥尚未配置，未核验票据，也未开通套餐');
    const mapped = appleProductFor(body.productId);
    if (!mapped) throw new BadRequestException('无法识别的苹果内购商品，套餐未变更');
    const payload = await this.fetchAppleReceipt(body.receipt, secret);
    if (payload.status !== 0) throw new BadRequestException('苹果票据未通过核验，套餐未变更');
    const purchases = [
      ...(payload.latest_receipt_info ?? []),
      ...(payload.receipt?.in_app ?? []),
    ];
    const matched = purchases.find((item) =>
      item.product_id === body.productId
      && (item.transaction_id === body.transactionId || item.original_transaction_id === body.transactionId),
    );
    if (!matched) throw new BadRequestException('票据中没有对应的商品和交易编号，套餐未变更');

    const existingEvent = await this.prisma.paymentWebhookEvent.findUnique({
      where: { provider_provider_event_id: { provider: 'apple', provider_event_id: body.transactionId } },
    });
    if (existingEvent) {
      return {
        verified: true, duplicate: true, tenantId, productId: body.productId,
        transactionId: body.transactionId, planId: mapped.planId,
        notice: '该笔苹果交易已经入账，没有重复开通。',
      };
    }

    const amount = mapped.billingCycle === 'yearly' ? mapped.plan.priceYearlyCny : mapped.plan.priceMonthlyCny;
    if (amount == null || amount <= 0) throw new BadRequestException('套餐价格未配置，套餐未变更');
    const idempotencyKey = `apple-${body.transactionId}`.slice(0, 128);
    const replay = await this.prisma.paymentOrder.findFirst({
      where: { tenant_id: tenantId, idempotency_key: idempotencyKey },
    });
    if (replay?.status === 'paid') {
      return {
        verified: true, duplicate: true, tenantId, productId: body.productId,
        transactionId: body.transactionId, planId: mapped.planId, orderNo: replay.order_no,
        notice: '该笔苹果交易已经入账，没有重复开通。',
      };
    }
    const orderNo = replay?.order_no ?? `CF${Date.now()}${randomUUID().replace(/-/g, '').slice(0, 10)}`;
    if (!replay) {
      try {
        await this.prisma.paymentOrder.create({
          data: {
            tenant_id: tenantId,
            order_no: orderNo,
            idempotency_key: idempotencyKey,
            market: 'cn',
            plan_id: mapped.plan.id,
            billing_cycle: mapped.billingCycle,
            order_type: 'subscription',
            product_name: mapped.plan.name,
            plan_snapshot: {
              version: CN_PLAN_VERSION,
              ...mapped.plan,
              originalAmount: amount,
              creditAmount: 0,
              payableAmount: amount,
              isUpgrade: false,
              remainingDays: 0,
            },
            amount,
            currency: 'CNY',
            payment_method: 'apple',
            status: 'pending',
            payment_url: null,
          },
        });
      } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error;
        const winner = await this.prisma.paymentOrder.findFirst({
          where: { tenant_id: tenantId, idempotency_key: idempotencyKey },
        });
        if (winner?.status === 'paid') {
          return {
            verified: true, duplicate: true, tenantId, productId: body.productId,
            transactionId: body.transactionId, planId: mapped.planId, orderNo: winner.order_no,
            notice: '该笔苹果交易已经入账，没有重复开通。',
          };
        }
        if (!winner) throw error;
        await this.markPaid({
          orderNo: winner.order_no,
          provider: 'apple',
          providerEventId: body.transactionId,
          providerOrderNo: body.transactionId,
          paidAmount: amount,
          payloadHash: createHash('sha256').update(body.receipt).digest('hex'),
          signatureValid: true,
        });
        return {
          verified: true, duplicate: false, tenantId, productId: body.productId,
          transactionId: body.transactionId, planId: mapped.planId, orderNo: winner.order_no,
          notice: '票据已通过苹果核验，套餐已按服务端入账结果更新。',
        };
      }
    }
    await this.markPaid({
      orderNo,
      provider: 'apple',
      providerEventId: body.transactionId,
      providerOrderNo: body.transactionId,
      paidAmount: amount,
      payloadHash: createHash('sha256').update(body.receipt).digest('hex'),
      signatureValid: true,
    });
    return {
      verified: true, duplicate: false, tenantId, productId: body.productId,
      transactionId: body.transactionId, planId: mapped.planId, orderNo,
      notice: '票据已通过苹果核验，套餐已按服务端入账结果更新。',
    };
  }

  private async fetchAppleReceipt(receipt: string, secret: string) {
    const post = async (sandbox: boolean) => {
      const endpoint = sandbox
        ? 'https://sandbox.itunes.apple.com/verifyReceipt'
        : 'https://buy.itunes.apple.com/verifyReceipt';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ 'receipt-data': receipt, password: secret, 'exclude-old-transactions': true }),
      });
      if (!response.ok) throw new ServiceUnavailableException('苹果票据核验暂时不可用，套餐未变更');
      return response.json() as Promise<{
        status?: number;
        latest_receipt_info?: Array<{ product_id?: string; transaction_id?: string; original_transaction_id?: string }>;
        receipt?: { in_app?: Array<{ product_id?: string; transaction_id?: string; original_transaction_id?: string }> };
      }>;
    };
    const preferSandbox = process.env.APPLE_IAP_SANDBOX === '1';
    const first = await post(preferSandbox);
    if (first.status === 21007) return post(true);
    if (first.status === 21008) return post(false);
    return first;
  }

  async requestRefund(tenantId: string, orderNo: string) {
    const order = await this.prisma.paymentOrder.findFirst({
      where: { tenant_id: tenantId, order_no: orderNo },
    });
    if (!order) throw new BadRequestException('订单不存在');
    if (order.status !== 'paid') throw new ConflictException(`订单当前${orderStatusText(order.status)}，不能申请退款`);
    const changed = await this.prisma.paymentOrder.updateMany({
      where: { order_no: orderNo, tenant_id: tenantId, status: 'paid' },
      data: { status: 'refund_pending' },
    });
    if (changed.count !== 1) throw new ConflictException('订单状态已变化，请刷新后重试');
    // 商户资料未配齐时保持退款处理中，不向支付宝发起真实退款，也不假装已退。
    if (order.payment_method === 'alipay' && alipayMerchantConfigured()) {
      try {
        const refundNo = `${orderNo}-refund`;
        const refunded = await refundPayment('alipay', orderNo, moneyNumber(order.amount), refundNo);
        return this.markRefunded(orderNo, refunded.refundNo);
      } catch (error) {
        if (error instanceof ConflictException || error instanceof BadRequestException) throw error;
        throw new ServiceUnavailableException('支付宝退款尚未确认，订单保持退款处理中，请稍后核对');
      }
    }
    return this.prisma.paymentOrder.findUnique({ where: { order_no: orderNo } });
  }

  async closePendingOrder(tenantId: string, orderNo: string) {
    const order = await this.prisma.paymentOrder.findFirst({
      where: { tenant_id: tenantId, order_no: orderNo },
    });
    if (!order) throw new BadRequestException('订单不存在');
    if (order.status !== 'pending') throw new ConflictException(`订单当前${orderStatusText(order.status)}，不能关闭`);
    if (!order.payment_method) throw new ConflictException('订单支付渠道缺失，请人工核对');
    if (order.payment_method !== 'bank_transfer') {
      try {
        const state = await queryPayment(order.payment_method, orderNo);
        if (state.state === 'paid') {
          await this.reconcileOrder(tenantId, orderNo);
          throw new ConflictException('订单已付款，不能关闭，请按退款流程处理');
        }
        if (state.state !== 'closed') await closePayment(order.payment_method, orderNo);
      } catch (error) {
        if (error instanceof ConflictException) throw error;
        throw new ServiceUnavailableException('支付平台尚未确认关单，订单保持原状态，请稍后核对');
      }
    }
    const changed = await this.prisma.paymentOrder.updateMany({
      where: { order_no: orderNo, tenant_id: tenantId, status: 'pending' },
      data: { status: 'closed' },
    });
    if (changed.count !== 1) throw new ConflictException('订单状态已变化，请刷新后重试');
    return this.prisma.paymentOrder.findUnique({ where: { order_no: orderNo } });
  }

  async reconcileOrder(tenantId: string, orderNo: string) {
    const order = await this.prisma.paymentOrder.findFirst({ where: { tenant_id: tenantId, order_no: orderNo } });
    if (!order) throw new BadRequestException('订单不存在');
    if (order.status !== 'pending') return order;
    if (!order.payment_method) throw new ConflictException('订单支付渠道缺失，请人工核对');
    let state;
    try { state = await queryPayment(order.payment_method, orderNo); }
    catch { throw new ServiceUnavailableException('支付平台暂未确认订单状态，请稍后核对'); }
    if (state.state === 'paid') {
      await this.markPaid({ orderNo, provider: order.payment_method, providerEventId: `${state.transactionId}:reconciled`,
        providerOrderNo: state.transactionId!, paidAmount: state.amount!,
        payloadHash: createHash('sha256').update(JSON.stringify(state)).digest('hex'), signatureValid: true });
    } else if (state.state === 'closed') {
      await this.prisma.paymentOrder.updateMany({ where: { tenant_id: tenantId, order_no: orderNo, status: 'pending' }, data: { status: 'closed' } });
    }
    return this.prisma.paymentOrder.findUnique({ where: { order_no: orderNo } });
  }

  async markPaid(input: {
    orderNo: string;
    provider: string;
    providerEventId: string;
    providerOrderNo: string;
    paidAmount: number;
    payloadHash: string;
    signatureValid: boolean;
  }) {
    if (!input.signatureValid) throw new BadRequestException('支付回调签名无效');
    if (!['wechat', 'alipay', 'bank_transfer', 'apple'].includes(input.provider)) {
      throw new BadRequestException('不支持的支付回调渠道');
    }
    return this.prisma.$transaction(async (tx: any) => {
      const duplicate = await tx.paymentWebhookEvent.findUnique({
        where: { provider_provider_event_id: { provider: input.provider, provider_event_id: input.providerEventId } },
      });
      if (duplicate) {
        if (duplicate.order_no !== input.orderNo) {
          throw new ConflictException('支付事件编号已用于另一笔订单');
        }
        return { duplicate: true, event: duplicate };
      }

      const initial = await tx.paymentOrder.findUnique({ where: { order_no: input.orderNo } });
      if (!initial) throw new BadRequestException('支付订单不存在');
      // Serialize different orders that mutate the same tenant's entitlement.
      // Re-read after waiting: a concurrent refund/payment may have changed state.
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${initial.tenant_id} FOR UPDATE`;
      const order = await tx.paymentOrder.findUnique({ where: { order_no: input.orderNo } });
      if (!order) throw new BadRequestException('支付订单不存在');
      if (order.payment_method !== input.provider) {
        throw new BadRequestException('支付回调渠道与订单不一致');
      }

      if (['paid', 'refund_pending', 'refunded'].includes(order.status)
        && order.payment_channel_order_no === input.providerOrderNo
        && Number(order.amount) === input.paidAmount && order.currency === 'CNY') {
        return { duplicate: true, event: null };
      }
      if (!PAYABLE_ORDER_STATES.includes(order.status)) throw new ConflictException(`订单当前${orderStatusText(order.status)}，不能支付`);
      if (Number(order.amount) !== input.paidAmount || order.currency !== 'CNY') {
        throw new BadRequestException('支付金额或币种与订单不一致');
      }

      const plan = (order.plan_snapshot as ChinaPlanDefinition | null)
        ?? LEGACY_CN_PLANS.find((item) => item.id === order.plan_id);
      if (!plan || plan.id !== order.plan_id || plan.custom || plan.id === 'free') throw new BadRequestException('订单套餐无效');
      const now = new Date();
      // Acquire the order transition before writing any entitlement. The enclosing
      // transaction rolls this back if a later entitlement/event write fails.
      const claimed = await tx.paymentOrder.updateMany({
        where: { order_no: order.order_no, tenant_id: order.tenant_id, status: 'pending' },
        data: { status: 'paid', paid_at: now, payment_channel_order_no: input.providerOrderNo },
      });
      if (claimed.count !== 1) throw new ConflictException('订单状态已变化，请刷新后重试');
      const previous = await tx.subscription.findUnique({ where: { tenant_id: order.tenant_id } });
      const snapshot = order.plan_snapshot as (ChinaPlanDefinition & { isUpgrade?: boolean; originalAmount?: number }) | null;
      const upgrade = Boolean(snapshot?.isUpgrade);
      // 同档同周期续费：从当前到期日往后延。升级补差价：旧套餐剩余时长已折成抵扣，新套餐从现在起算一个完整周期。
      const remaining = !upgrade && previous?.status === 'active' && previous.plan === plan.id
        && previous.current_period_end && new Date(previous.current_period_end).getTime() > now.getTime();
      const periodEnd = subscriptionPeriodEnd(
        remaining ? new Date(previous.current_period_end) : now,
        order.billing_cycle === 'yearly' ? 'yearly' : 'monthly',
      );
      const listAmount = moneyNumber(
        snapshot?.originalAmount
          ?? (order.billing_cycle === 'yearly' ? plan.priceYearlyCny : plan.priceMonthlyCny)
          ?? order.amount,
      );
      const limits = {
        max_accounts: plan.platformLimit,
        max_members: plan.memberLimit ?? ({ free: 1, creator: 1, pro: 1, team: 5, enterprise: 20 }[plan.id]),
        max_storage_gb: plan.storageGb ?? ({ free: 1, creator: 5, pro: 5, team: 50, enterprise: -1 }[plan.id]),
        max_publishes_monthly: plan.monthlyPostQuota,
        max_ai_tokens_monthly: plan.aiTokenQuota,
      };

      const subscription = await tx.subscription.upsert({
        where: { tenant_id: order.tenant_id },
        create: {
          tenant_id: order.tenant_id, plan: plan.id, billing_cycle: order.billing_cycle,
          amount: listAmount, currency: order.currency, current_period_start: now,
          current_period_end: periodEnd, status: 'active', payment_method: order.payment_method,
        },
        update: {
          plan: plan.id, billing_cycle: order.billing_cycle, amount: listAmount,
          current_period_start: now, current_period_end: periodEnd, status: 'active',
          cancel_at_period_end: false, cancelled_at: null, payment_method: order.payment_method,
        },
      });
      await tx.tenant.update({
        where: { id: order.tenant_id },
        data: { plan: plan.id, plan_expires_at: periodEnd, limits },
      });
      await tx.paymentOrder.update({
        where: { order_no: order.order_no },
        data: { subscription_id: subscription.id },
      });
      const event = await tx.paymentWebhookEvent.create({
        data: {
          provider: input.provider, provider_event_id: input.providerEventId,
          order_no: order.order_no, signature_valid: true, payload_hash: input.payloadHash,
          processed_at: now,
        },
      });
      return { duplicate: false, event, subscription };
    });
  }

  async markRefunded(orderNo: string, providerRefundNo: string) {
    if (typeof orderNo !== 'string' || !orderNo.trim()
      || typeof providerRefundNo !== 'string' || !providerRefundNo.trim()) {
      throw new BadRequestException('退款凭据不完整，请核对订单号和渠道退款号');
    }
    return this.prisma.$transaction(async (tx: any) => {
      const initial = await tx.paymentOrder.findUnique({ where: { order_no: orderNo } });
      if (!initial) throw new BadRequestException('退款订单不存在');
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${initial.tenant_id} FOR UPDATE`;
      const order = await tx.paymentOrder.findUnique({ where: { order_no: orderNo } });
      if (!order) throw new BadRequestException('退款订单不存在');
      if (order.status === 'refunded' && order.refund_channel_order_no === providerRefundNo) {
        return order;
      }
      if (order.status !== 'refund_pending') {
        throw new ConflictException(`订单当前${orderStatusText(order.status)}，不能完成退款`);
      }
      if (!order.subscription_id) {
        throw new ConflictException('退款订单未关联订阅，请人工核对');
      }
      const otherPaidOrder = await tx.paymentOrder.findFirst({
        where: {
          tenant_id: order.tenant_id,
          order_no: { not: order.order_no },
          status: { in: ['paid', 'refund_pending'] },
        },
      });
      if (otherPaidOrder) {
        throw new ConflictException('存在其他未退清的购买记录，需核对剩余会员时长后处理退款');
      }
      const revoked = await tx.subscription.updateMany({
        where: { id: order.subscription_id, tenant_id: order.tenant_id },
        data: { status: 'refunded', cancel_at_period_end: true, cancelled_at: new Date() },
      });
      if (revoked.count !== 1) throw new ConflictException('退款订单与订阅归属不一致，请人工核对');
      await tx.tenant.update({
        where: { id: order.tenant_id },
        data: { plan: 'free', plan_expires_at: new Date() },
      });
      return tx.paymentOrder.update({
        where: { order_no: orderNo },
        data: { status: 'refunded', refund_channel_order_no: providerRefundNo },
      });
    });
  }
}
