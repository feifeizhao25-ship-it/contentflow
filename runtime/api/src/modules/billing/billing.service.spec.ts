import { generateKeyPairSync } from 'crypto';
import { CN_PLANS } from './plans.constant';
import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { BillingService } from './billing.service';

describe('BillingService', () => {
  const originalEnv = process.env;
  beforeEach(() => { process.env = { ...originalEnv }; });
  afterAll(() => { process.env = originalEnv; });

  function prisma(overrides: any = {}) {
    return {
      paymentOrder: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => ({ id: 'order-id', ...data })),
        ...overrides.paymentOrder,
      },
      subscription: {
        findUnique: jest.fn().mockResolvedValue(null),
        ...overrides.subscription,
      },
      $transaction: overrides.$transaction,
    } as any;
  }

  function activeCreator(now = Date.now(), elapsedDays = 0, totalDays = 30) {
    const day = 24 * 60 * 60 * 1000;
    return {
      plan: 'creator', status: 'active', amount: 59, billing_cycle: 'monthly',
      current_period_start: new Date(now - elapsedDays * day),
      current_period_end: new Date(now + (totalDays - elapsedDays) * day),
    };
  }

  it('uses the server-side RMB price and ignores any client amount', async () => {
    process.env.BANK_TRANSFER_ACCOUNT_NAME = '奥瑞科技';
    process.env.BANK_TRANSFER_ACCOUNT_NO = 'verified-account';
    const db = prisma();
    const service = new BillingService(db);
    const order = await service.createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'intent-123456');
    expect(order.amount).toBe(99);
    expect((order as any).plan_snapshot.priceMonthlyCny).toBe(99);
    expect((order as any).originalAmount).toBe(99);
    expect((order as any).creditAmount).toBe(0);
    expect(order.currency).toBe('CNY');
    expect(order.status).toBe('pending');
    expect(order.orderNo).toBe(order.order_no);
    expect(order.orderNo).toBeTruthy();
    expect(order.paymentUrl).toBe(order.payment_url);
  });

  it('does not sell the business plan while its quota is unconfirmed', async () => {
    process.env.BANK_TRANSFER_ACCOUNT_NAME = '测试商户';
    process.env.BANK_TRANSFER_ACCOUNT_NO = 'verified-account';
    const db = prisma();
    await expect(new BillingService(db).createOrder('tenant-1', {
      planId: 'enterprise', billingCycle: 'yearly', paymentMethod: 'bank_transfer',
    }, 'enterprise-123456')).rejects.toThrow('企业定制版需联系顾问签约开通，暂不支持在线直接下单');
    expect(db.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('returns the same order for the same idempotency key and request', async () => {
    const existing = {
      tenant_id: 'tenant-1', idempotency_key: 'intent-123456', plan_id: 'pro',
      billing_cycle: 'monthly', payment_method: 'bank_transfer', amount: 128,
    };
    const db = prisma({ paymentOrder: { findFirst: jest.fn().mockResolvedValue(existing) } });
    const result = await new BillingService(db).createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'intent-123456');
    expect(result).toMatchObject({ ...existing, amount: 128, paymentUrl: null, creditAmount: 0 });
    expect(db.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('rejects reusing an idempotency key with different order parameters', async () => {
    const db = prisma({ paymentOrder: { findFirst: jest.fn().mockResolvedValue({
      plan_id: 'team', billing_cycle: 'monthly', payment_method: 'bank_transfer', amount: 699,
    }) } });
    await expect(new BillingService(db).createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'intent-123456')).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not create an orphan order when the payment provider is not configured', async () => {
    delete process.env.BANK_TRANSFER_ACCOUNT_NAME;
    delete process.env.BANK_TRANSFER_ACCOUNT_NO;
    const db = prisma();
    await expect(new BillingService(db).createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'intent-123456')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(db.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('rejects the unconfirmed business plan before any order is created', async () => {
    const db = prisma();
    await expect(new BillingService(db).createOrder('tenant-1', {
      planId: 'enterprise', billingCycle: 'monthly', paymentMethod: 'alipay',
    }, 'intent-enterprise')).rejects.toThrow('企业定制版需联系顾问签约开通，暂不支持在线直接下单');
    expect(db.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('rejects free plans from self-service checkout', async () => {
    const service = new BillingService(prisma());
    await expect(service.createOrder('tenant-1', {
      planId: 'free', billingCycle: 'yearly', paymentMethod: 'bank_transfer',
    }, 'intent-123456')).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([false, true])('activates purchased entitlement in one transaction (snapshot=%s)', async (hasSnapshot) => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      paymentWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'event-1' }),
      },
      paymentOrder: {
        findUnique: jest.fn().mockResolvedValue({
          order_no: 'CF1', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
          payment_method: 'bank_transfer', amount: 128, currency: 'CNY', status: 'pending',
          plan_snapshot: hasSnapshot ? CN_PLANS.find((plan) => plan.id === 'pro') : null,
        }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      subscription: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn().mockResolvedValue({ id: 'sub-1' }) },
      tenant: { update: jest.fn().mockResolvedValue({}) },
    };
    const db = prisma({ $transaction: jest.fn((callback) => callback(tx)) });
    const result = await new BillingService(db).markPaid({
      orderNo: 'CF1', provider: 'bank_transfer', providerEventId: 'receipt-1',
      providerOrderNo: 'bank-serial-1', paidAmount: 128, payloadHash: 'sha256', signatureValid: true,
    });
    expect(result.duplicate).toBe(false);
    expect(tx.subscription.upsert).toHaveBeenCalled();
    expect(tx.tenant.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ plan: 'pro', limits: expect.objectContaining({ max_publishes_monthly: 500 }) }),
    }));
    expect(tx.paymentOrder.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ subscription_id: 'sub-1' }),
    }));
    expect(tx.paymentWebhookEvent.create).toHaveBeenCalled();
  });

  it('charges only the prorated difference when an active creator upgrades to pro', async () => {
    process.env.BANK_TRANSFER_ACCOUNT_NAME = '奥瑞科技';
    process.env.BANK_TRANSFER_ACCOUNT_NO = 'verified-account';
    const db = prisma({ subscription: { findUnique: jest.fn().mockResolvedValue(activeCreator()) } });
    const order = await new BillingService(db).createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'upgrade-123456');
    expect(order.isUpgrade).toBe(true);
    expect(order.originalAmount).toBe(99);
    expect(order.creditAmount).toBeGreaterThan(58.9);
    expect(order.amount).toBeLessThan(40.1);
    expect(order.amount).toBe(order.payableAmount);
    expect(db.paymentOrder.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        amount: order.amount,
        plan_snapshot: expect.objectContaining({ originalAmount: 99, isUpgrade: true }),
      }),
    }));
  });

  it('does not credit a same-plan renewal order', async () => {
    process.env.BANK_TRANSFER_ACCOUNT_NAME = '奥瑞科技';
    process.env.BANK_TRANSFER_ACCOUNT_NO = 'verified-account';
    const db = prisma({ subscription: { findUnique: jest.fn().mockResolvedValue(activeCreator(Date.now(), 10, 30)) } });
    const order = await new BillingService(db).createOrder('tenant-1', {
      planId: 'creator', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'renew-12345678');
    expect(order.isUpgrade).toBe(false);
    expect(order.creditAmount).toBe(0);
    expect(order.amount).toBe(59);
  });

  it('credits unused monthly time when quoting a yearly upgrade', async () => {
    const db = prisma({ subscription: { findUnique: jest.fn().mockResolvedValue(activeCreator()) } });
    const quote = await new BillingService(db).quoteUpgradeForTenant('tenant-1', 'pro', 'yearly');
    expect(quote.isUpgrade).toBe(true);
    expect(quote.originalAmount).toBe(990);
    expect(quote.creditAmount).toBeGreaterThan(58.9);
    expect(quote.payableAmount).toBeLessThan(931.1);
  });

  it('charges the full price when a free tenant buys a paid plan', async () => {
    process.env.BANK_TRANSFER_ACCOUNT_NAME = '奥瑞科技';
    process.env.BANK_TRANSFER_ACCOUNT_NO = 'verified-account';
    const db = prisma();
    const order = await new BillingService(db).createOrder('tenant-1', {
      planId: 'creator', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'free-buy-123456');
    expect(order.isUpgrade).toBe(false);
    expect(order.amount).toBe(59);
  });

  it('clamps leftover yearly credit when the new monthly price is lower', async () => {
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const db = prisma({
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          plan: 'creator', status: 'active', amount: 590, billing_cycle: 'yearly',
          current_period_start: new Date(now),
          current_period_end: new Date(now + 365 * day),
        }),
      },
    });
    const quote = await new BillingService(db).quoteUpgradeForTenant('tenant-1', 'pro', 'monthly');
    expect(quote.isUpgrade).toBe(true);
    expect(quote.payableAmount).toBe(0.01);
    expect(quote.creditAmount).toBe(98.99);
  });

  it('does not credit a downgrade order', async () => {
    process.env.BANK_TRANSFER_ACCOUNT_NAME = '奥瑞科技';
    process.env.BANK_TRANSFER_ACCOUNT_NO = 'verified-account';
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const db = prisma({
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          plan: 'pro', status: 'active', amount: 99, billing_cycle: 'monthly',
          current_period_start: new Date(now),
          current_period_end: new Date(now + 30 * day),
        }),
      },
    });
    const order = await new BillingService(db).createOrder('tenant-1', {
      planId: 'creator', billingCycle: 'monthly', paymentMethod: 'bank_transfer',
    }, 'downgrade-123456');
    expect(order.isUpgrade).toBe(false);
    expect(order.creditAmount).toBe(0);
    expect(order.amount).toBe(59);
  });

  it('quotes the mid-cycle upgrade payable amount without creating an order', async () => {
    const db = prisma({ subscription: { findUnique: jest.fn().mockResolvedValue(activeCreator(Date.now(), 15, 30)) } });
    const quote = await new BillingService(db).quoteUpgradeForTenant('tenant-1', 'pro', 'monthly');
    expect(quote.isUpgrade).toBe(true);
    expect(quote.originalAmount).toBe(99);
    expect(quote.creditAmount).toBeGreaterThan(29.4);
    expect(quote.creditAmount).toBeLessThan(29.6);
    expect(quote.payableAmount).toBeGreaterThan(69.4);
    expect(quote.payableAmount).toBeLessThan(69.6);
    expect(db.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('treats a repeated refund notification with the same refund number as success', async () => {
    const refunded = { order_no: 'CF1', status: 'refunded', payment_channel_order_no: 'payment-1', refund_channel_order_no: 'refund-1' };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      paymentOrder: { findUnique: jest.fn().mockResolvedValue(refunded), findFirst: jest.fn(), update: jest.fn() },
      subscription: { updateMany: jest.fn() }, tenant: { update: jest.fn() },
    };
    const db = prisma({ $transaction: jest.fn((callback) => callback(tx)) });
    const result = await new BillingService(db).markRefunded('CF1', 'refund-1');
    expect(result).toBe(refunded);
    expect(tx.subscription.updateMany).not.toHaveBeenCalled();
    expect(tx.paymentOrder.update).not.toHaveBeenCalled();
  });

  it('activates a prorated upgrade from now and stores the new plan list price', async () => {
    const previousEnd = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      paymentWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'event-1' }),
      },
      paymentOrder: {
        findUnique: jest.fn().mockResolvedValue({
          order_no: 'CF-UP', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
          payment_method: 'bank_transfer', amount: 40, currency: 'CNY', status: 'pending',
          plan_snapshot: {
            ...CN_PLANS.find((plan) => plan.id === 'pro'),
            originalAmount: 99, creditAmount: 59, payableAmount: 40, isUpgrade: true, remainingDays: 30,
          },
        }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          plan: 'creator', status: 'active', amount: 59, billing_cycle: 'monthly',
          current_period_end: previousEnd,
        }),
        upsert: jest.fn().mockResolvedValue({ id: 'sub-1' }),
      },
      tenant: { update: jest.fn().mockResolvedValue({}) },
    };
    const db = prisma({ $transaction: jest.fn((callback) => callback(tx)) });
    const before = Date.now();
    await new BillingService(db).markPaid({
      orderNo: 'CF-UP', provider: 'bank_transfer', providerEventId: 'receipt-up',
      providerOrderNo: 'bank-serial-up', paidAmount: 40, payloadHash: 'sha256', signatureValid: true,
    });
    const upsert = tx.subscription.upsert.mock.calls[0][0];
    expect(upsert.update.plan).toBe('pro');
    expect(upsert.update.amount).toBe(99);
    expect(upsert.update.current_period_start.getTime()).toBeGreaterThanOrEqual(before);
    expect(upsert.update.current_period_end.getTime()).toBeGreaterThan(previousEnd.getTime());
    expect(upsert.update.current_period_end.getTime()).toBeLessThan(before + 40 * 24 * 60 * 60 * 1000);
  });

  it('rejects a callback whose paid amount is the full plan price instead of the prorated order amount', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      paymentWebhookEvent: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      paymentOrder: {
        findUnique: jest.fn().mockResolvedValue({
          order_no: 'CF-UP', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
          payment_method: 'alipay', amount: 40, currency: 'CNY', status: 'pending',
          plan_snapshot: { ...CN_PLANS.find((plan) => plan.id === 'pro'), originalAmount: 99, payableAmount: 40, isUpgrade: true },
        }),
        updateMany: jest.fn(), update: jest.fn(),
      },
      subscription: { findUnique: jest.fn(), upsert: jest.fn() },
      tenant: { update: jest.fn() },
    };
    const db = prisma({ $transaction: jest.fn((callback) => callback(tx)) });
    await expect(new BillingService(db).markPaid({
      orderNo: 'CF-UP', provider: 'alipay', providerEventId: 'evt',
      providerOrderNo: 'ali-1', paidAmount: 99, payloadHash: 'sha256', signatureValid: true,
    })).rejects.toThrow('支付金额或币种与订单不一致');
    expect(tx.subscription.upsert).not.toHaveBeenCalled();
  });

  it('extends current_period_end on a same-plan renewal instead of resetting the cycle', async () => {
    const previousEnd = new Date('2027-01-15T00:00:00.000Z');
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      paymentWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'event-1' }),
      },
      paymentOrder: {
        findUnique: jest.fn().mockResolvedValue({
          order_no: 'CF-RENEW', tenant_id: 'tenant-1', plan_id: 'creator', billing_cycle: 'monthly',
          payment_method: 'bank_transfer', amount: 59, currency: 'CNY', status: 'pending',
          plan_snapshot: {
            ...CN_PLANS.find((plan) => plan.id === 'creator'),
            originalAmount: 59, creditAmount: 0, payableAmount: 59, isUpgrade: false,
          },
        }),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      subscription: {
        findUnique: jest.fn().mockResolvedValue({
          plan: 'creator', status: 'active', amount: 59, billing_cycle: 'monthly',
          current_period_end: previousEnd,
        }),
        upsert: jest.fn().mockResolvedValue({ id: 'sub-1' }),
      },
      tenant: { update: jest.fn().mockResolvedValue({}) },
    };
    const db = prisma({ $transaction: jest.fn((callback) => callback(tx)) });
    await new BillingService(db).markPaid({
      orderNo: 'CF-RENEW', provider: 'bank_transfer', providerEventId: 'receipt-renew',
      providerOrderNo: 'bank-serial-renew', paidAmount: 59, payloadHash: 'sha256', signatureValid: true,
    });
    const upsert = tx.subscription.upsert.mock.calls[0][0];
    expect(upsert.update.current_period_end.toISOString()).toBe('2027-02-15T00:00:00.000Z');
    expect(upsert.update.amount).toBe(59);
  });

  it('refuses Apple receipts when the shared secret is missing', async () => {
    delete process.env.APPLE_IAP_SHARED_SECRET;
    await expect(new BillingService(prisma()).verifyAppleReceipt('tenant-1', {
      receipt: 'receipt', productId: 'cn.fenfaxia.creator.monthly', transactionId: '1001',
    })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('activates the mapped plan only after Apple confirms the product and transaction', async () => {
    process.env.APPLE_IAP_SHARED_SECRET = 'shared-secret';
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 0,
        latest_receipt_info: [{ product_id: 'cn.fenfaxia.creator.monthly', transaction_id: '1001' }],
      }),
    }) as any;
    const created: any[] = [];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      paymentWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'event-apple' }),
      },
      paymentOrder: {
        findUnique: jest.fn().mockImplementation(() => created[0] ?? null),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      subscription: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({ id: 'sub-apple' }),
      },
      tenant: { update: jest.fn().mockResolvedValue({}) },
    };
    const db = prisma({
      paymentOrder: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => {
          created[0] = { ...data, amount: data.amount, currency: 'CNY', status: 'pending' };
          return created[0];
        }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    });
    db.paymentWebhookEvent = { findUnique: jest.fn().mockResolvedValue(null) };
    try {
      const result = await new BillingService(db).verifyAppleReceipt('tenant-1', {
        receipt: 'receipt-data', productId: 'cn.fenfaxia.creator.monthly', transactionId: '1001',
      });
      expect(result.verified).toBe(true);
      expect(result.planId).toBe('creator');
      expect(result.duplicate).toBe(false);
      expect(tx.subscription.upsert).toHaveBeenCalled();
      expect(tx.tenant.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ plan: 'creator' }),
      }));
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('does not activate a plan when the Apple receipt names a different transaction', async () => {
    process.env.APPLE_IAP_SHARED_SECRET = 'shared-secret';
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 0,
        latest_receipt_info: [{ product_id: 'cn.fenfaxia.creator.monthly', transaction_id: '9999' }],
      }),
    }) as any;
    const db = prisma();
    db.paymentWebhookEvent = { findUnique: jest.fn() };
    try {
      await expect(new BillingService(db).verifyAppleReceipt('tenant-1', {
        receipt: 'receipt-data', productId: 'cn.fenfaxia.creator.monthly', transactionId: '1001',
      })).rejects.toBeInstanceOf(BadRequestException);
      expect(db.paymentOrder.create).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('does not create an Alipay order when merchant credentials are missing', async () => {
    delete process.env.ALIPAY_APP_ID;
    delete process.env.ALIPAY_PRIVATE_KEY;
    delete process.env.ALIPAY_PUBLIC_KEY;
    delete process.env.ALIPAY_SELLER_ID;
    delete process.env.ALIPAY_NOTIFY_URL;
    delete process.env.ALIPAY_RETURN_URL;
    const db = prisma();
    await expect(new BillingService(db).createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay',
    }, 'alipay-off-123')).rejects.toThrow('支付宝尚未开通，未创建订单');
    expect(db.paymentOrder.create).not.toHaveBeenCalled();
  });

  it('creates a prorated Alipay upgrade order and signs the payable difference', async () => {
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    process.env.ALIPAY_APP_ID = '2026000000000000';
    process.env.ALIPAY_PRIVATE_KEY = keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    process.env.ALIPAY_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    process.env.ALIPAY_SELLER_ID = 'seller-1';
    process.env.ALIPAY_NOTIFY_URL = 'https://api.example.cn/api/v1/billing/callbacks/alipay';
    process.env.ALIPAY_RETURN_URL = 'https://app.example.cn/payment/result';
    let saved: any;
    const db = prisma({
      subscription: { findUnique: jest.fn().mockResolvedValue(activeCreator()) },
      paymentOrder: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) => (saved = { id: 'order-id', ...data })),
        update: jest.fn().mockImplementation(({ data }) => (saved = { ...saved, ...data })),
      },
    });
    const order = await new BillingService(db).createOrder('tenant-1', {
      planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay', payScene: 'page',
    }, 'alipay-upgrade-1');
    expect(order.isUpgrade).toBe(true);
    expect(order.amount).toBeLessThan(40.1);
    expect(order.paymentUrl).toContain('https://openapi.alipay.com/gateway.do');
    expect(decodeURIComponent(order.paymentUrl)).toContain(`"total_amount":"${Number(order.amount).toFixed(2)}"`);
    expect(decodeURIComponent(order.paymentUrl)).not.toContain('"total_amount":"99.00"');
  });

  it('treats a repeated Alipay payment event as already processed', async () => {
    const duplicate = { provider: 'alipay', provider_event_id: 'ALI1:TRADE_SUCCESS', order_no: 'CF1' };
    const tx = {
      paymentWebhookEvent: { findUnique: jest.fn().mockResolvedValue(duplicate), create: jest.fn() },
      paymentOrder: { findUnique: jest.fn(), updateMany: jest.fn() },
      subscription: { upsert: jest.fn() },
      tenant: { update: jest.fn() },
    };
    const db = prisma({ $transaction: jest.fn((callback) => callback(tx)) });
    const result = await new BillingService(db).markPaid({
      orderNo: 'CF1', provider: 'alipay', providerEventId: 'ALI1:TRADE_SUCCESS',
      providerOrderNo: 'ALI1', paidAmount: 40, payloadHash: 'sha256', signatureValid: true,
    });
    expect(result).toEqual({ duplicate: true, event: duplicate });
    expect(tx.subscription.upsert).not.toHaveBeenCalled();
    expect(tx.tenant.update).not.toHaveBeenCalled();
  });
});
