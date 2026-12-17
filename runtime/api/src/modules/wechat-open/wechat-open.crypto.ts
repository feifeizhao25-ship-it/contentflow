import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'crypto';

const BLOCK = 32;

export function wechatSha1(parts: string[]): string {
  return createHash('sha1').update([...parts].sort().join('')).digest('hex');
}

export function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

export function decodeEncodingAesKey(encodingAesKey: string): Buffer {
  const key = Buffer.from(`${encodingAesKey}=`, 'base64');
  if (key.length !== 32) throw new Error('消息加密密钥无效');
  return key;
}

function pkcs7Pad(input: Buffer): Buffer {
  const remainder = input.length % BLOCK;
  const pad = remainder === 0 ? BLOCK : BLOCK - remainder;
  return Buffer.concat([input, Buffer.alloc(pad, pad)]);
}

function pkcs7Unpad(input: Buffer): Buffer {
  if (!input.length) throw new Error('微信消息解密失败');
  const pad = input[input.length - 1];
  if (pad < 1 || pad > BLOCK || pad > input.length) throw new Error('微信消息解密失败');
  for (let i = 0; i < pad; i += 1) {
    if (input[input.length - 1 - i] !== pad) throw new Error('微信消息解密失败');
  }
  return input.subarray(0, input.length - pad);
}

/** 微信第三方平台消息：AES-256-CBC，IV 为密钥前 16 字节。明文结构为 16 字节随机串 + 4 字节长度 + 消息 + AppId。 */
export function encryptWechatMessage(plain: string, appId: string, encodingAesKey: string): string {
  const key = decodeEncodingAesKey(encodingAesKey);
  const msg = Buffer.from(plain, 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(msg.length, 0);
  const packed = pkcs7Pad(Buffer.concat([randomBytes(16), len, msg, Buffer.from(appId, 'utf8')]));
  const cipher = createCipheriv('aes-256-cbc', key, key.subarray(0, 16));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(packed), cipher.final()]).toString('base64');
}

export function decryptWechatMessage(encrypt: string, encodingAesKey: string, expectAppId?: string): { message: string; appId: string } {
  const key = decodeEncodingAesKey(encodingAesKey);
  const decipher = createDecipheriv('aes-256-cbc', key, key.subarray(0, 16));
  decipher.setAutoPadding(false);
  const decrypted = pkcs7Unpad(Buffer.concat([
    decipher.update(Buffer.from(encrypt, 'base64')),
    decipher.final(),
  ]));
  if (decrypted.length < 20) throw new Error('微信消息解密失败');
  const msgLen = decrypted.readUInt32BE(16);
  if (msgLen < 0 || 20 + msgLen > decrypted.length) throw new Error('微信消息解密失败');
  const message = decrypted.subarray(20, 20 + msgLen).toString('utf8');
  const appId = decrypted.subarray(20 + msgLen).toString('utf8');
  if (expectAppId && appId !== expectAppId) throw new Error('微信消息与第三方平台应用不匹配');
  return { message, appId };
}

export function extractEncrypt(raw: string, body: unknown): string {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    const value = record.Encrypt ?? record.encrypt;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  const cdata = /<Encrypt><!\[CDATA\[([\s\S]*?)\]\]><\/Encrypt>/.exec(raw)?.[1];
  const plain = /<Encrypt>([^<]+)<\/Encrypt>/.exec(raw)?.[1];
  return (cdata ?? plain ?? '').trim();
}

export function xmlText(xml: string, tag: string): string {
  const cdata = new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`).exec(xml)?.[1];
  const plain = new RegExp(`<${tag}>([^<]*)<\\/${tag}>`).exec(xml)?.[1];
  return (cdata ?? plain ?? '').trim();
}

export type DecryptedEvent =
  | { kind: 'ticket'; ticket: string }
  | { kind: 'ignore' }
  | { kind: 'invalid' };

/** 只收下 component_verify_ticket。授权成功等其它推送回 success，不落票据。 */
export function classifyWechatEvent(message: string): DecryptedEvent {
  const info = xmlText(message, 'InfoType');
  if (info && info !== 'component_verify_ticket') return { kind: 'ignore' };
  const ticket = xmlText(message, 'ComponentVerifyTicket');
  if (!ticket) return { kind: 'invalid' };
  return { kind: 'ticket', ticket };
}
