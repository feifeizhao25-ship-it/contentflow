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

function encryptFromXml(xml: string): string {
  const cdata = /<Encrypt><!\[CDATA\[([\s\S]*?)\]\]><\/Encrypt>/.exec(xml)?.[1];
  const plain = /<Encrypt>([^<]+)<\/Encrypt>/.exec(xml)?.[1];
  return (cdata ?? plain ?? '').trim();
}

function encryptFromRecord(record: Record<string, unknown>): string {
  const direct = record.Encrypt ?? record.encrypt;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const nested = record.xml;
  if (nested && typeof nested === 'object') {
    const inner = nested as Record<string, unknown>;
    const value = inner.Encrypt ?? inner.encrypt;
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Array.isArray(value) && typeof value[0] === 'string' && value[0].trim()) return value[0].trim();
  }
  return '';
}

/** 从原始 XML 文本、JSON 对象或已解析的 XML 字符串里取出 Encrypt 密文。 */
export function extractEncrypt(raw: string, body: unknown): string {
  if (typeof body === 'string' && body.trim()) {
    const fromBody = encryptFromXml(body);
    if (fromBody) return fromBody;
  }
  if (Buffer.isBuffer(body) && body.length) {
    const fromBuffer = encryptFromXml(body.toString('utf8'));
    if (fromBuffer) return fromBuffer;
  }
  if (body && typeof body === 'object') {
    const fromObject = encryptFromRecord(body as Record<string, unknown>);
    if (fromObject) return fromObject;
  }
  return encryptFromXml(String(raw ?? ''));
}

/** 控制器读取推送原文：优先 rawBody，其次 XML 文本 body。 */
export function readWechatPushRaw(rawBody: Buffer | undefined, body: unknown): string {
  if (rawBody && rawBody.length) return rawBody.toString('utf8');
  if (typeof body === 'string') return body;
  if (Buffer.isBuffer(body)) return body.toString('utf8');
  return '';
}

export function isSafeWechatAppId(appId: string): boolean {
  return /^[A-Za-z0-9_-]{2,64}$/.test(String(appId ?? '').trim());
}

export function buildWechatTextReply(toUser: string, fromUser: string, content: string, createTime: number): string {
  return (
    `<xml><ToUserName><![CDATA[${toUser}]]></ToUserName>` +
    `<FromUserName><![CDATA[${fromUser}]]></FromUserName>` +
    `<CreateTime>${createTime}</CreateTime>` +
    `<MsgType><![CDATA[text]]></MsgType>` +
    `<Content><![CDATA[${content}]]></Content></xml>`
  );
}

/** 安全模式回包：Encrypt + MsgSignature + TimeStamp + Nonce。 */
export function encryptWechatReply(
  plain: string,
  appId: string,
  encodingAesKey: string,
  token: string,
  timestamp: string,
  nonce: string,
): string {
  const encrypt = encryptWechatMessage(plain, appId, encodingAesKey);
  const msgSignature = wechatSha1([token, timestamp, nonce, encrypt]);
  return (
    `<xml><Encrypt><![CDATA[${encrypt}]]></Encrypt>` +
    `<MsgSignature><![CDATA[${msgSignature}]]></MsgSignature>` +
    `<TimeStamp>${timestamp}</TimeStamp>` +
    `<Nonce><![CDATA[${nonce}]]></Nonce></xml>`
  );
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
