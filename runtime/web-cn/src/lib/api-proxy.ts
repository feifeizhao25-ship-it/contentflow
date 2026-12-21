import type { NextRequest } from 'next/server';

/** 需要原样带给后端的请求头（小写）。其余一律不转发，避免把客户端伪造的内部头带进去。
 *  用法与原因见 src/app/api/v1/[...path]/route.ts。 */
export const FORWARDED_REQUEST_HEADERS = [
  'content-type',
  'accept',
  'accept-language',
  'user-agent',
  'x-forwarded-for',
  'x-request-id',
  'idempotency-key',
  // 短视频播放器（Safari / AVPlayer / ExoPlayer）依赖 Range 才能拖动进度
  'range',
  'if-range',
  // 微信支付 V3 异步通知的平台签名
  'wechatpay-timestamp',
  'wechatpay-nonce',
  'wechatpay-signature',
  'wechatpay-serial',
  'wechatpay-signature-type',
  // 支付适配器的可信回调（HMAC）
  'x-payment-timestamp',
  'x-payment-signature',
];

export const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'content-disposition',
  'content-length',
  'content-range',
  'accept-ranges',
  'retry-after',
  'cache-control',
  'x-export-truncated',
];

export function apiOrigin(): string {
  return (process.env.API_INTERNAL_URL || 'http://api:4000').replace(/\/$/, '');
}

/** 只接受 `Bearer <token>`，拒绝其它 Authorization 写法，避免把 Basic 等凭据转给后端。 */
export function readBearerAuthorization(value: string | null | undefined): string | null {
  const raw = String(value ?? '').trim();
  const match = /^Bearer\s+(\S+)$/i.exec(raw);
  return match ? `Bearer ${match[1]}` : null;
}

export function buildUpstreamHeaders(request: Pick<NextRequest, 'headers' | 'cookies'>): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // 网页端只持有 httpOnly 的 ff_token，由这里换成 Authorization。
  // 移动端没有该 Cookie，只带 Authorization: Bearer；Cookie 优先，避免客户端头覆盖网页会话。
  const token = request.cookies.get('ff_token')?.value;
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
    return headers;
  }
  const bearer = readBearerAuthorization(request.headers.get('authorization'));
  if (bearer) headers.set('authorization', bearer);
  return headers;
}
