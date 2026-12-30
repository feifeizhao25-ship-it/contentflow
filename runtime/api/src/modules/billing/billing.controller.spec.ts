import { BillingController, domesticRenewalNotice } from './billing.controller';
import { CN_PLANS, PLANS } from './plans.constant';
import { createHmac, createSign, generateKeyPairSync } from 'crypto';
import { canonicalAlipayParams } from './alipay.adapter';

describe('BillingController', () => {
  const originalSecret = process.env.PAYMENT_CALLBACK_SECRET;
  afterEach(() => {
    if (originalSecret === undefined) delete process.env.PAYMENT_CALLBACK_SECRET;
    else process.env.PAYMENT_CALLBACK_SECRET = originalSecret;
  });
  it('returns the five canonical plan tiers in order', () => {
    // getPlans is deliberately public and does not touch persistence. Inject a
    // minimal typed test double so the constructor contract remains covered.
    const controller = new BillingController({} as any, {} as any);
    const { plans } = controller.getPlans('global');

    expect(plans).toBe(PLANS);
    expect(plans.map((p) => p.id)).toEqual(['free', 'starter', 'pro', 'team', 'enterprise']);

    const [free, starter, pro, team, enterprise] = plans;
    expect([free.priceMonthlyUsd, free.platformLimit, free.monthlyPostQuota]).toEqual([0, 3, 10]);
    expect([starter.priceMonthlyUsd, starter.platformLimit, starter.monthlyPostQuota]).toEqual([29, 5, 100]);
    expect([pro.priceMonthlyUsd, pro.platformLimit, pro.monthlyPostQuota]).toEqual([99, 15, 500]);
    expect([team.priceMonthlyUsd, team.platformLimit, team.monthlyPostQuota]).toEqual([299, 30, 2000]);
    expect(enterprise.priceMonthlyUsd).toBeNull();
    expect(enterprise.platformLimit).toBe(-1);
    expect(enterprise.monthlyPostQuota).toBe(-1);
    expect(plans.map((p) => p.aiTokenQuota)).toEqual([
      50000, 500000, 2500000, 10000000, -1,
    ]);
    expect(enterprise.custom).toBe(true);
  });

  it('returns the 2026-12-13 RMB plans for the China market', () => {
    const controller = new BillingController({} as any, {} as any);
    const result = controller.getPlans('cn');
    expect(result.market).toBe('cn');
    expect(result.plans.map((plan) => plan.id)).toEqual(['free', 'creator', 'pro', 'team', 'enterprise']);
    expect(CN_PLANS.map((plan) => plan.priceMonthlyCny)).toEqual([0, 59, 99, 299, null]);
    expect(CN_PLANS.map((plan) => plan.priceYearlyCny)).toEqual([0, 590, 990, 2990, 29990]);
    expect(CN_PLANS[0].monthlyPostQuota).toBe(5);
    expect(CN_PLANS.find((plan) => plan.id === 'pro')?.monthlyImageQuota).toBe(120);
    expect(CN_PLANS.find((plan) => plan.id === 'pro')?.videoLaunch).toBe('coming_soon');
    expect(CN_PLANS.find((plan) => plan.id === 'creator')?.monthlyVideoQuota).toBe(0);
    expect(result.plans.map((plan) => plan.priceMonthlyCny)).not.toEqual(expect.arrayContaining([499, 1999]));
  });

  it('applies free limits when a paid subscription has expired', async () => {
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue({
        plan: 'pro',
        plan_expires_at: new Date(Date.now() - 60000),
        limits: { max_ai_tokens_monthly: 2500000 },
      }) },
      usageMeter: { findFirst: jest.fn().mockResolvedValue({ ai_tokens: 123 }) },
    };
    const result = await new BillingController(prisma as any, {} as any).getSubscription({
      user: { tenantId: 'tenant-1' },
    });
    expect(result.plan).toBe('free');
    expect(result.expired).toBe(true);
    expect(result.monthlyQuota).toBe(50000);
    expect(result.limits.max_ai_tokens_monthly).toBe(50000);
    expect(result.limits.max_accounts).toBe(1);
  });

  it('keeps the purchased account cap out of the expired subscription display', async () => {
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue({
        plan: 'pro',
        plan_expires_at: new Date('2026-11-01T00:00:00Z'),
        limits: { max_accounts: 10, max_ai_tokens_monthly: 2500000 },
      }) },
      usageMeter: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const result = await new BillingController(prisma as any, {} as any).getSubscription({
      user: { tenantId: 'tenant-1' },
    });
    expect(result.expired).toBe(true);
    expect(result.plan).toBe('free');
    expect(result.limits.max_accounts).toBe(1);
  });

  it('marks Business quota unconfirmed without changing the free fallback', async () => {
    const previous = process.env.MARKET_REGION;
    process.env.MARKET_REGION = 'cn';
    try {
      const prisma = {
        tenant: { findUnique: jest.fn().mockResolvedValue({
          plan: 'enterprise',
          plan_expires_at: new Date(Date.now() + 86_400_000),
          limits: {},
        }) },
        usageMeter: { findFirst: jest.fn().mockResolvedValue({ ai_tokens: 10 }) },
      };
      const result = await new BillingController(prisma as any, {} as any).getSubscription({
        user: { tenantId: 'tenant-1' },
      });
      expect(result.plan).toBe('enterprise');
      expect(result.quotaStatus).toBe('unconfirmed');
      expect(result.aiTokens.quotaStatus).toBe('unconfirmed');
      expect(result.renewalNotice).toContain('不会自动扣款');
      const now = Date.parse('2026-10-23T00:00:00Z');
      expect(domesticRenewalNotice('pro', new Date(now + 3 * 86400000), now)).toContain('不会自动扣款');
      expect(domesticRenewalNotice('pro', new Date(now + 30 * 86400000), now)).toBeNull();
      expect(domesticRenewalNotice('free', new Date(now + 86400000), now)).toBeNull();
    } finally {
      process.env.MARKET_REGION = previous;
    }
  });

  it('accepts a fresh correctly signed internal payment callback', async () => {
    process.env.PAYMENT_CALLBACK_SECRET = 'test-secret-that-is-at-least-32-characters';
    const billing = { markPaid: jest.fn().mockResolvedValue({ duplicate: false }) };
    const controller = new BillingController({} as any, billing as any);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = { eventId: 'evt-1', provider: 'bank_adapter', orderNo: 'CF1', status: 'paid' as const, providerOrderNo: 'BANK1', amount: 128 };
    const signed = `${timestamp}.${body.eventId}.${body.provider}.${body.orderNo}.${body.status}.${body.providerOrderNo}.${body.amount}`;
    const signature = createHmac('sha256', process.env.PAYMENT_CALLBACK_SECRET).update(signed).digest('hex');
    await controller.trustedPaymentCallback(timestamp, signature, body);
    expect(billing.markPaid).toHaveBeenCalledWith(expect.objectContaining({ orderNo: 'CF1', paidAmount: 128, signatureValid: true }));
  });

  it('rejects a forged internal payment callback', async () => {
    process.env.PAYMENT_CALLBACK_SECRET = 'test-secret-that-is-at-least-32-characters';
    const controller = new BillingController({} as any, { markPaid: jest.fn() } as any);
    const body = { eventId: 'evt-1', provider: 'bank_adapter', orderNo: 'CF1', status: 'paid' as const, providerOrderNo: 'BANK1', amount: 128 };
    await expect(controller.trustedPaymentCallback(String(Math.floor(Date.now() / 1000)), '00', body)).rejects.toThrow('签名无效');
  });

  it('verifies a real Alipay RSA2 notification before activating entitlement', async () => {
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    process.env.ALIPAY_APP_ID = '2026000000000000';
    process.env.ALIPAY_SELLER_ID = 'seller-1';
    process.env.ALIPAY_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const body: Record<string, string> = {
      app_id: process.env.ALIPAY_APP_ID,
      seller_id: process.env.ALIPAY_SELLER_ID,
      out_trade_no: 'CF1001', trade_no: 'ALI1001',
      trade_status: 'TRADE_SUCCESS', total_amount: '128.00',
    };
    const signer = createSign('RSA-SHA256'); signer.update(canonicalAlipayParams(body)); signer.end();
    body.sign = signer.sign(keys.privateKey, 'base64'); body.sign_type = 'RSA2';
    const billing = { markPaid: jest.fn().mockResolvedValue({ duplicate: false }) };
    const response = { type: jest.fn().mockReturnThis(), send: jest.fn().mockReturnValue('sent') };
    await new BillingController({} as any, billing as any).alipayCallback(body, response as any);
    expect(billing.markPaid).toHaveBeenCalledWith(expect.objectContaining({
      orderNo: 'CF1001', providerOrderNo: 'ALI1001', paidAmount: 128, signatureValid: true,
    }));
    expect(response.type).toHaveBeenCalledWith('text/plain');
    expect(response.send).toHaveBeenCalledWith('success');
  });

  it('rejects a validly signed callback for another Alipay seller', async () => {
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    process.env.ALIPAY_APP_ID = '2026000000000000';
    process.env.ALIPAY_SELLER_ID = 'seller-expected';
    process.env.ALIPAY_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const body: Record<string, string> = {
      app_id: process.env.ALIPAY_APP_ID, seller_id: 'seller-attacker',
      out_trade_no: 'CF1001', trade_no: 'ALI1001', trade_status: 'TRADE_SUCCESS', total_amount: '128.00',
    };
    const signer = createSign('RSA-SHA256'); signer.update(canonicalAlipayParams(body)); signer.end();
    body.sign = signer.sign(keys.privateKey, 'base64'); body.sign_type = 'RSA2';
    await expect(new BillingController({} as any, { markPaid: jest.fn() } as any)
      .alipayCallback(body, {} as any)).rejects.toThrow('商户不匹配');
  });

  describe('getPlans default market follows the deployment edition', () => {
    const original = process.env.MARKET_REGION;
    afterEach(() => {
      if (original === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = original;
    });
    const controller = () => new BillingController({} as any, {} as any);

    it('domestic deployment: no parameter returns the RMB plans, not USD', () => {
      delete process.env.MARKET_REGION;
      const r = controller().getPlans(undefined);
      expect(r.market).toBe('cn');
      expect(JSON.stringify(r.plans)).not.toMatch(/priceMonthlyUsd/);
    });

    it('international deployment: no parameter returns the USD plans', () => {
      process.env.MARKET_REGION = 'global';
      const r = controller().getPlans(undefined);
      expect(r.market).toBe('global');
      expect(r.plans).toBe(PLANS);
    });

    it('an explicit market always wins; junk falls back to the edition default', () => {
      process.env.MARKET_REGION = 'global';
      expect(controller().getPlans('cn').market).toBe('cn');
      delete process.env.MARKET_REGION;
      expect(controller().getPlans('global').market).toBe('global');
      expect(controller().getPlans('mars').market).toBe('cn');
    });
  });

  it('reports Alipay as closed until the full merchant set is configured', () => {
    const original = { ...process.env };
    delete process.env.ALIPAY_APP_ID;
    delete process.env.ALIPAY_PRIVATE_KEY;
    delete process.env.ALIPAY_PUBLIC_KEY;
    delete process.env.ALIPAY_SELLER_ID;
    delete process.env.ALIPAY_NOTIFY_URL;
    delete process.env.ALIPAY_RETURN_URL;
    try {
      const status = new BillingController({} as any, {} as any).paymentStatus();
      expect(status.alipay).toBe(false);
      expect(status.alipayNotice).toContain('支付宝尚未开通');
    } finally {
      process.env = original;
    }
  });

  it('returns a server-computed upgrade quote for the authenticated tenant', async () => {
    const billing = {
      quoteUpgradeForTenant: jest.fn().mockResolvedValue({
        planId: 'pro', billingCycle: 'monthly', originalAmount: 99, creditAmount: 59,
        payableAmount: 40, isUpgrade: true, remainingDays: 30,
      }),
    };
    const result = await new BillingController({} as any, billing as any).getUpgradeQuote(
      { user: { tenantId: 'tenant-1' } }, 'pro', 'monthly',
    );
    expect(billing.quoteUpgradeForTenant).toHaveBeenCalledWith('tenant-1', 'pro', 'monthly');
    expect(result.payableAmount).toBe(40);
  });
});
