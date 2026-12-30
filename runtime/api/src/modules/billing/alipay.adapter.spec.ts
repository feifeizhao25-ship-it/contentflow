import { createSign, createVerify, generateKeyPairSync } from 'crypto';
import {
  alipayMerchantConfigured,
  canonicalAlipayParams,
  createAlipayCheckout,
  createAlipayPagePay,
  createAlipayWapPay,
  resolveAlipayPayScene,
  verifyAlipayNotify,
} from './alipay.adapter';

describe('支付宝 RSA2 适配器', () => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const original = { ...process.env };
  beforeEach(() => {
    process.env.ALIPAY_APP_ID = '2026000000000000';
    process.env.ALIPAY_PRIVATE_KEY = keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    process.env.ALIPAY_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    process.env.ALIPAY_SELLER_ID = 'seller-1';
    process.env.ALIPAY_NOTIFY_URL = 'https://api.example.cn/api/v1/billing/callbacks/alipay';
    process.env.ALIPAY_RETURN_URL = 'https://app.example.cn/payment/result';
    delete process.env.ALIPAY_GATEWAY_URL;
  });
  afterEach(() => { process.env = { ...original }; });

  it('生成正式网关 RSA2 下单地址且金额来自服务端', () => {
    const result = createAlipayPagePay({ orderNo: 'CF1001', amount: 128, subject: '专业版' });
    const url = new URL(result.paymentUrl);
    expect(url.origin + url.pathname).toBe('https://openapi.alipay.com/gateway.do');
    expect(url.searchParams.get('sign_type')).toBe('RSA2');
    expect(url.searchParams.get('method')).toBe('alipay.trade.page.pay');
    expect(url.searchParams.get('biz_content')).toContain('"total_amount":"128.00"');
    expect(url.searchParams.get('biz_content')).toContain('FAST_INSTANT_TRADE_PAY');
    const params = Object.fromEntries(url.searchParams.entries());
    const verifier = createVerify('RSA-SHA256');
    verifier.update(canonicalAlipayParams(params, false)); verifier.end();
    expect(verifier.verify(process.env.ALIPAY_PUBLIC_KEY!, params.sign, 'base64')).toBe(true);
  });

  it('手机网站支付使用 wap 方法与 QUICK_WAP_WAY，金额仍来自服务端', () => {
    const result = createAlipayWapPay({ orderNo: 'CF1002', amount: 40, subject: '专业版' });
    const url = new URL(result.paymentUrl);
    expect(url.searchParams.get('method')).toBe('alipay.trade.wap.pay');
    expect(url.searchParams.get('biz_content')).toContain('QUICK_WAP_WAY');
    expect(url.searchParams.get('biz_content')).toContain('"total_amount":"40.00"');
    const params = Object.fromEntries(url.searchParams.entries());
    const verifier = createVerify('RSA-SHA256');
    verifier.update(canonicalAlipayParams(params, false)); verifier.end();
    expect(verifier.verify(process.env.ALIPAY_PUBLIC_KEY!, params.sign, 'base64')).toBe(true);
  });

  it('按场景或手机 UA 选择电脑网站或手机网站支付', () => {
    expect(resolveAlipayPayScene({ payScene: 'wap' })).toBe('wap');
    expect(resolveAlipayPayScene({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe('wap');
    expect(resolveAlipayPayScene({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe('page');
    expect(createAlipayCheckout({ orderNo: 'CF1', amount: 1, subject: 'x', payScene: 'wap' }).payScene).toBe('wap');
  });

  it('请求时间戳是北京时间（GMT+8）：支付宝按北京时间校验，UTC 时间会慢 8 小时被判为无效时间戳', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-01T00:30:05Z'));
    try {
      const url = new URL(createAlipayPagePay({ orderNo: 'CF1', amount: 1, subject: 'x' }).paymentUrl);
      expect(url.searchParams.get('timestamp')).toBe('2026-10-01 08:30:05');
    } finally {
      jest.useRealTimers();
    }
  });

  it('只接受支付宝公钥验证通过的通知', () => {
    const payload: Record<string, string> = { app_id: process.env.ALIPAY_APP_ID!, out_trade_no: 'CF1001', trade_no: 'ALI1', trade_status: 'TRADE_SUCCESS', total_amount: '128.00', seller_id: 'seller-1' };
    const signer = createSign('RSA-SHA256'); signer.update(canonicalAlipayParams(payload)); signer.end();
    payload.sign = signer.sign(process.env.ALIPAY_PRIVATE_KEY!, 'base64');
    expect(verifyAlipayNotify(payload)).toBe(true);
    expect(verifyAlipayNotify({ ...payload, total_amount: '1.00' })).toBe(false);
    expect(verifyAlipayNotify({ ...payload, sign: 'not-a-signature' })).toBe(false);
  });

  it('商户资料缺一项即视为支付宝未开通', () => {
    expect(alipayMerchantConfigured()).toBe(true);
    delete process.env.ALIPAY_SELLER_ID;
    expect(alipayMerchantConfigured()).toBe(false);
  });
});
