import { BillingService } from './billing.service';
import { onlinePaymentEnabled } from './payment-switch';

describe('online payment switch', () => {
  const original = process.env;
  afterEach(() => { process.env = original; });

  it('defaults to off and does not create an order', async () => {
    process.env = { ...original };
    delete process.env.ONLINE_PAYMENT_ENABLED;
    expect(onlinePaymentEnabled()).toBe(false);
    const create = jest.fn();
    const service = new BillingService({ paymentOrder: { findFirst: jest.fn(), create } } as never);
    await expect(service.createOrder('t', { planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay' }, 'idem-key-1')).rejects.toThrow(/在线支付未开放/);
    expect(create).not.toHaveBeenCalled();
  });

  it('uses an English refusal on the international edition', async () => {
    process.env = { ...original, MARKET_REGION: 'global' };
    delete process.env.ONLINE_PAYMENT_ENABLED;
    const service = new BillingService({ paymentOrder: { findFirst: jest.fn(), create: jest.fn() } } as never);
    await expect(service.createOrder('t', { planId: 'pro', billingCycle: 'monthly', paymentMethod: 'alipay' }, 'idem-key-1')).rejects.toThrow(/No charge was made/);
  });
});
