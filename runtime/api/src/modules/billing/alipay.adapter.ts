import { createSign, createVerify } from 'crypto';

export type AlipayNotify = Record<string, string | undefined>;
export type AlipayPayScene = 'page' | 'wap';

const ALLOWED_GATEWAYS = [
  'https://openapi.alipay.com/gateway.do',
  'https://openapi-sandbox.dl.alipaydev.com/gateway.do',
];

function pem(value: string): string {
  return value.replace(/\\n/g, '\n').trim();
}

export function canonicalAlipayParams(params: AlipayNotify, excludeSignType = true): string {
  return Object.entries(params)
    .filter(([key, value]) => key !== 'sign' && (!excludeSignType || key !== 'sign_type') && value != null && value !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

/** 电脑网站支付与手机网站支付共用同一组商户资料。缺一项即视为未开通。 */
export function alipayMerchantConfigured(): boolean {
  return Boolean(
    process.env.ALIPAY_APP_ID
    && process.env.ALIPAY_PRIVATE_KEY
    && process.env.ALIPAY_PUBLIC_KEY
    && process.env.ALIPAY_SELLER_ID
    && process.env.ALIPAY_NOTIFY_URL
    && process.env.ALIPAY_RETURN_URL,
  );
}

export function resolveAlipayPayScene(input: { payScene?: string; userAgent?: string }): AlipayPayScene {
  if (input.payScene === 'wap' || input.payScene === 'page') return input.payScene;
  const ua = String(input.userAgent || '');
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua) ? 'wap' : 'page';
}

function alipayGateway(): string {
  const gateway = process.env.ALIPAY_GATEWAY_URL || 'https://openapi.alipay.com/gateway.do';
  if (!ALLOWED_GATEWAYS.includes(gateway)) throw new Error('支付宝网关地址无效');
  return gateway;
}

function beijingTimestamp(now = Date.now()): string {
  // 支付宝要求北京时间 yyyy-MM-dd HH:mm:ss。原来用 UTC，整整慢 8 小时。
  return new Date(now + 8 * 3600_000).toISOString().replace('T', ' ').slice(0, 19);
}

function signedAlipayCheckout(input: {
  orderNo: string;
  amount: number;
  subject: string;
  method: 'alipay.trade.page.pay' | 'alipay.trade.wap.pay';
  productCode: 'FAST_INSTANT_TRADE_PAY' | 'QUICK_WAP_WAY';
}): { paymentUrl: string; signedPayload: string } {
  const appId = process.env.ALIPAY_APP_ID || '';
  const privateKey = process.env.ALIPAY_PRIVATE_KEY || '';
  const notifyUrl = process.env.ALIPAY_NOTIFY_URL || '';
  const returnUrl = process.env.ALIPAY_RETURN_URL || '';
  if (!appId || !privateKey || !notifyUrl || !returnUrl) throw new Error('支付宝下单配置不完整');
  for (const url of [notifyUrl, returnUrl]) {
    if (new URL(url).protocol !== 'https:') throw new Error('支付宝回调与返回地址必须使用 HTTPS');
  }
  const biz: Record<string, string> = {
    out_trade_no: input.orderNo,
    product_code: input.productCode,
    total_amount: input.amount.toFixed(2),
    subject: input.subject,
  };
  if (input.method === 'alipay.trade.wap.pay') biz.quit_url = returnUrl;
  const params: Record<string, string> = {
    app_id: appId,
    biz_content: JSON.stringify(biz),
    charset: 'utf-8',
    format: 'JSON',
    method: input.method,
    notify_url: notifyUrl,
    return_url: returnUrl,
    sign_type: 'RSA2',
    timestamp: beijingTimestamp(),
    version: '1.0',
  };
  // 请求签名包含 sign_type；异步通知验签按支付宝规范排除 sign_type。
  const signedPayload = canonicalAlipayParams(params, false);
  const signer = createSign('RSA-SHA256');
  signer.update(signedPayload, 'utf8');
  signer.end();
  const sign = signer.sign(pem(privateKey), 'base64');
  const query = new URLSearchParams({ ...params, sign }).toString();
  return { paymentUrl: `${alipayGateway()}?${query}`, signedPayload };
}

export function createAlipayPagePay(input: {
  orderNo: string;
  amount: number;
  subject: string;
}): { paymentUrl: string; signedPayload: string } {
  return signedAlipayCheckout({
    ...input,
    method: 'alipay.trade.page.pay',
    productCode: 'FAST_INSTANT_TRADE_PAY',
  });
}

export function createAlipayWapPay(input: {
  orderNo: string;
  amount: number;
  subject: string;
}): { paymentUrl: string; signedPayload: string } {
  return signedAlipayCheckout({
    ...input,
    method: 'alipay.trade.wap.pay',
    productCode: 'QUICK_WAP_WAY',
  });
}

export function createAlipayCheckout(input: {
  orderNo: string;
  amount: number;
  subject: string;
  payScene?: string;
  userAgent?: string;
}): { paymentUrl: string; signedPayload: string; payScene: AlipayPayScene } {
  const payScene = resolveAlipayPayScene(input);
  const created = payScene === 'wap' ? createAlipayWapPay(input) : createAlipayPagePay(input);
  return { ...created, payScene };
}

export function verifyAlipayNotify(params: AlipayNotify): boolean {
  const publicKey = process.env.ALIPAY_PUBLIC_KEY || '';
  const signature = params.sign || '';
  if (!publicKey || !signature) return false;
  const verifier = createVerify('RSA-SHA256');
  verifier.update(canonicalAlipayParams(params), 'utf8');
  verifier.end();
  try {
    return verifier.verify(pem(publicKey), signature, 'base64');
  } catch {
    return false;
  }
}
