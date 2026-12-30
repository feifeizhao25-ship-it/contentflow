import { BillingService } from './billing.service';
import { queryPayment, closePayment, refundPayment } from './payment-reconciliation';
jest.mock('./payment-reconciliation', () => ({ queryPayment: jest.fn(), closePayment: jest.fn(), refundPayment: jest.fn() }));

describe('provider-confirmed order reconciliation', () => {
  const original = process.env;
  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...original };
  });
  afterEach(() => { process.env = original; });
  const order = { order_no: 'CF1', tenant_id: 'tenant', status: 'pending', payment_method: 'wechat' };
  function fixture() {
    const db = { paymentOrder: {
      findFirst: jest.fn().mockResolvedValue(order), findUnique: jest.fn().mockResolvedValue(order),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    } };
    return { db, service: new BillingService(db as any) };
  }
  it('keeps the local order open when provider close fails', async () => {
    const { db, service } = fixture();
    (queryPayment as jest.Mock).mockResolvedValue({ state: 'pending' });
    (closePayment as jest.Mock).mockRejectedValue(new Error('timeout'));
    await expect(service.closePendingOrder('tenant', 'CF1')).rejects.toThrow('尚未确认关单');
    expect(db.paymentOrder.updateMany).not.toHaveBeenCalled();
  });
  it('closes locally only after successful provider closure', async () => {
    const { db, service } = fixture();
    (queryPayment as jest.Mock).mockResolvedValue({ state: 'pending' });
    (closePayment as jest.Mock).mockResolvedValue(undefined);
    await service.closePendingOrder('tenant', 'CF1');
    expect(closePayment).toHaveBeenCalledWith('wechat', 'CF1');
    expect(db.paymentOrder.updateMany).toHaveBeenCalledWith({ where: { order_no: 'CF1', tenant_id: 'tenant', status: 'pending' }, data: { status: 'closed' } });
  });
  it('reconciles a paid order rather than closing it', async () => {
    const { db, service } = fixture();
    (queryPayment as jest.Mock).mockResolvedValue({ state: 'paid', transactionId: 'WX1', amount: 99 });
    const paid = jest.spyOn(service, 'markPaid').mockResolvedValue({ duplicate: false } as any);
    await expect(service.closePendingOrder('tenant', 'CF1')).rejects.toThrow('订单已付款');
    expect(paid).toHaveBeenCalledWith(expect.objectContaining({ provider: 'wechat', orderNo: 'CF1', paidAmount: 99, providerOrderNo: 'WX1' }));
    expect(closePayment).not.toHaveBeenCalled();
    expect(db.paymentOrder.updateMany).not.toHaveBeenCalled();
  });
  it('does not contact providers for a different tenant order', async () => {
    const { db, service } = fixture();
    db.paymentOrder.findFirst.mockResolvedValue(null as any);
    await expect(service.reconcileOrder('other', 'CF1')).rejects.toThrow('订单不存在');
    expect(db.paymentOrder.findFirst).toHaveBeenCalledWith({ where: { tenant_id: 'other', order_no: 'CF1' } });
    expect(queryPayment).not.toHaveBeenCalled();
  });
  it('keeps state unchanged when query cannot be verified', async () => {
    const { db, service } = fixture();
    (queryPayment as jest.Mock).mockRejectedValue(new Error('bad signature'));
    await expect(service.reconcileOrder('tenant', 'CF1')).rejects.toThrow('暂未确认');
    expect(db.paymentOrder.updateMany).not.toHaveBeenCalled();
  });
  it('completes an Alipay refund only after the provider confirms it', async () => {
    process.env.ALIPAY_APP_ID = 'test';
    process.env.ALIPAY_PRIVATE_KEY = 'test';
    process.env.ALIPAY_PUBLIC_KEY = 'test';
    process.env.ALIPAY_SELLER_ID = 'seller';
    process.env.ALIPAY_NOTIFY_URL = 'https://api.example.cn/api/v1/billing/callbacks/alipay';
    process.env.ALIPAY_RETURN_URL = 'https://app.example.cn/payment/result';
    const paid = { order_no: 'CF1', tenant_id: 'tenant', status: 'paid', payment_method: 'alipay', amount: 40 };
    const db = { paymentOrder: {
      findFirst: jest.fn().mockResolvedValue(paid),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn(),
    } };
    const service = new BillingService(db as any);
    (refundPayment as jest.Mock).mockResolvedValue({ refundNo: 'ALI-REFUND-1' });
    const marked = jest.spyOn(service, 'markRefunded').mockResolvedValue({ status: 'refunded' } as any);
    await service.requestRefund('tenant', 'CF1');
    expect(refundPayment).toHaveBeenCalledWith('alipay', 'CF1', 40, 'CF1-refund');
    expect(marked).toHaveBeenCalledWith('CF1', 'ALI-REFUND-1');
  });
  it('keeps an Alipay refund pending when the provider does not confirm', async () => {
    process.env.ALIPAY_APP_ID = 'test';
    process.env.ALIPAY_PRIVATE_KEY = 'test';
    process.env.ALIPAY_PUBLIC_KEY = 'test';
    process.env.ALIPAY_SELLER_ID = 'seller';
    process.env.ALIPAY_NOTIFY_URL = 'https://api.example.cn/api/v1/billing/callbacks/alipay';
    process.env.ALIPAY_RETURN_URL = 'https://app.example.cn/payment/result';
    const paid = { order_no: 'CF1', tenant_id: 'tenant', status: 'paid', payment_method: 'alipay', amount: 40 };
    const db = { paymentOrder: {
      findFirst: jest.fn().mockResolvedValue(paid),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    } };
    (refundPayment as jest.Mock).mockRejectedValue(new Error('timeout'));
    await expect(new BillingService(db as any).requestRefund('tenant', 'CF1')).rejects.toThrow('退款处理中');
    expect(db.paymentOrder.updateMany).toHaveBeenCalledWith({
      where: { order_no: 'CF1', tenant_id: 'tenant', status: 'paid' }, data: { status: 'refund_pending' },
    });
  });
  it('leaves an Alipay refund pending when merchant credentials are missing', async () => {
    delete process.env.ALIPAY_APP_ID;
    delete process.env.ALIPAY_PRIVATE_KEY;
    delete process.env.ALIPAY_PUBLIC_KEY;
    delete process.env.ALIPAY_SELLER_ID;
    delete process.env.ALIPAY_NOTIFY_URL;
    delete process.env.ALIPAY_RETURN_URL;
    const paid = { order_no: 'CF1', tenant_id: 'tenant', status: 'paid', payment_method: 'alipay', amount: 40 };
    const pending = { ...paid, status: 'refund_pending' };
    const db = { paymentOrder: {
      findFirst: jest.fn().mockResolvedValue(paid),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue(pending),
    } };
    const result = await new BillingService(db as any).requestRefund('tenant', 'CF1');
    expect(result).toEqual(pending);
    expect(refundPayment).not.toHaveBeenCalled();
  });
});
