import { createHmac } from 'node:crypto';
import { md5Hex, randomNonce } from './official-runtime';

/** B 站开放平台签名版本 2.0：对 x-bili- 头按字典序拼接后做 HMAC-SHA256。 */
export function bilibiliSignedHeaders(input: {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  body: string;
  timestamp?: number;
  nonce?: string;
}): Record<string, string> {
  const timestamp = String(input.timestamp ?? Math.floor(Date.now() / 1000));
  const nonce = input.nonce ?? randomNonce();
  const contentMd5 = md5Hex(input.body);
  const unsigned = [
    `x-bili-accesskeyid:${input.clientId}`,
    `x-bili-content-md5:${contentMd5}`,
    'x-bili-signature-method:HMAC-SHA256',
    `x-bili-signature-nonce:${nonce}`,
    'x-bili-signature-version:2.0',
    `x-bili-timestamp:${timestamp}`,
  ].join('\n');
  const signature = createHmac('sha256', input.clientSecret).update(unsigned).digest('hex');
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'Access-Token': input.accessToken,
    Authorization: signature,
    'X-Bili-Accesskeyid': input.clientId,
    'X-Bili-Content-Md5': contentMd5,
    'X-Bili-Signature-Method': 'HMAC-SHA256',
    'X-Bili-Signature-Nonce': nonce,
    'X-Bili-Signature-Version': '2.0',
    'X-Bili-Timestamp': timestamp,
  };
}
