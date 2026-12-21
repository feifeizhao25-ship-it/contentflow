/**
 * 浏览器 UUID。HTTPS / localhost 上走 `crypto.randomUUID()`；
 * 备案前的 HTTP 预览里 Chrome 不暴露该方法，改用 `getRandomValues` 生成 RFC 4122 v4。
 * `crypto` 完全不可用时再用时间戳和 `Math.random` 兜底，避免下单弹窗直接抛错。
 */

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function bytesToUuidV4(bytes: Uint8Array): string {
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function fallbackUuidV4(): string {
  const time = Date.now().toString(16).padStart(12, '0').slice(-12);
  const rand = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  const variant = (8 + Math.floor(Math.random() * 4)).toString(16);
  return `${time.slice(0, 8)}-${time.slice(8, 12)}-4${rand().slice(1)}-${variant}${rand().slice(1)}-${rand()}${rand()}${rand()}`;
}

export function randomUuid(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return bytesToUuidV4(bytes);
  }
  return fallbackUuidV4();
}

export function isUuidV4(value: string): boolean {
  return UUID_V4.test(value);
}
