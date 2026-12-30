import { AlipaySdk } from 'alipay-sdk';
import { queryPayment, closePayment, refundPayment, queryRefund } from './payment-reconciliation';
jest.mock('alipay-sdk', () => ({ AlipaySdk: jest.fn() }));
describe('verified Alipay management calls', () => {
  const original = process.env;
  const exec = jest.fn();
  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...original, ALIPAY_APP_ID: 'test', ALIPAY_PRIVATE_KEY: 'test', ALIPAY_PUBLIC_KEY: 'test' };
    (AlipaySdk as jest.Mock).mockImplementation(() => ({ exec }));
  });
  afterEach(() => { process.env = original; });
  it('requires SDK response verification and binds the order number', async () => {
    exec.mockResolvedValue({ code: '10000', out_trade_no: 'CF1', trade_no: 'ALI1', trade_status: 'TRADE_SUCCESS', total_amount: '99.00' });
    expect(await queryPayment('alipay', 'CF1')).toEqual({ state: 'paid', transactionId: 'ALI1', amount: 99 });
    expect(exec).toHaveBeenCalledWith('alipay.trade.query', { bizContent: { out_trade_no: 'CF1' } }, { validateSign: true });
  });
  it('rejects another order even if the response reports success', async () => {
    exec.mockResolvedValue({ code: '10000', out_trade_no: 'CF2', trade_status: 'TRADE_CLOSED' });
    await expect(queryPayment('alipay', 'CF1')).rejects.toThrow('未确认');
    await expect(closePayment('alipay', 'CF1')).rejects.toThrow('未确认');
  });
  it('fails closed when signature verification fails', async () => {
    exec.mockRejectedValue(new Error('signature invalid'));
    await expect(closePayment('alipay', 'CF1')).rejects.toThrow('signature invalid');
    expect(exec).toHaveBeenCalledWith('alipay.trade.close', expect.anything(), { validateSign: true });
  });
  it('refunds through the verified Alipay API and binds the merchant order', async () => {
    exec.mockResolvedValue({ code: '10000', out_trade_no: 'CF1', trade_no: 'ALI-REFUND-1', fund_change: 'Y' });
    expect(await refundPayment('alipay', 'CF1', 40, 'CF1-refund')).toEqual({ refundNo: 'ALI-REFUND-1', fundChange: 'Y' });
    expect(exec).toHaveBeenCalledWith('alipay.trade.refund', {
      bizContent: { out_trade_no: 'CF1', refund_amount: '40.00', out_request_no: 'CF1-refund' },
    }, { validateSign: true });
  });
  it('does not treat a mismatched refund response as success', async () => {
    exec.mockResolvedValue({ code: '10000', out_trade_no: 'CF2', trade_no: 'ALI-REFUND-1' });
    await expect(refundPayment('alipay', 'CF1', 40, 'CF1-refund')).rejects.toThrow('未确认');
  });
  it('queries an Alipay refund by merchant refund request number', async () => {
    exec.mockResolvedValue({ code: '10000', out_trade_no: 'CF1', trade_no: 'ALI-REFUND-1', refund_amount: '40.00', refund_status: 'REFUND_SUCCESS' });
    expect(await queryRefund('alipay', 'CF1', 'CF1-refund')).toEqual({ refundNo: 'ALI-REFUND-1' });
    expect(exec).toHaveBeenCalledWith('alipay.trade.fastpay.refund.query', {
      bizContent: { out_trade_no: 'CF1', out_request_no: 'CF1-refund' },
    }, { validateSign: true });
  });
});
