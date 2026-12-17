/**
 * 微信开放平台第三方平台凭证。只从环境变量读取，仓库里不写真实值。
 * 五把都空，或只配了一部分，都视为未配置，调用方返回中文说明而不是 500。
 */

export const WECHAT_OPEN_NOT_CONFIGURED =
  '微信开放平台第三方平台凭证尚未配置。请先在生产环境配置微信开放平台第三方平台凭证后再授权绑定公众号。';

export const WECHAT_OPEN_INCOMPLETE =
  '微信开放平台第三方平台凭证不完整。请在生产环境同时配置应用编号、应用密钥、消息校验令牌、消息加密密钥和授权回调地址。';

export const WECHAT_OPEN_BAD_AES =
  '微信开放平台消息加密密钥长度不正确，请检查生产环境配置。';

export const WECHAT_OPEN_BAD_REDIRECT =
  '微信开放平台授权回调地址必须是 https 链接，请检查生产环境配置。';

export const WECHAT_TOKEN_KEY_MISSING =
  '令牌加密密钥未配置，无法保存公众号授权。请先在生产环境配置令牌加密密钥。';

export const WECHAT_OPEN_LEGACY_HINT =
  '也没有配置单个公众号，暂时不能发布到公众号。';

export interface WechatOpenCredentials {
  appId: string;
  secret: string;
  token: string;
  encodingAesKey: string;
  redirectUri: string;
}

export function readWechatOpenConfig(env: NodeJS.ProcessEnv = process.env):
  | { configured: true; credentials: WechatOpenCredentials }
  | { configured: false; message: string } {
  const appId = String(env.WECHAT_OPEN_COMPONENT_APPID ?? '').trim();
  const secret = String(env.WECHAT_OPEN_COMPONENT_SECRET ?? '').trim();
  const token = String(env.WECHAT_OPEN_VERIFY_TOKEN ?? '').trim();
  const encodingAesKey = String(env.WECHAT_OPEN_ENCODING_AES_KEY ?? '').trim();
  const redirectUri = String(env.WECHAT_OPEN_REDIRECT_URI ?? '').trim();
  const values = [appId, secret, token, encodingAesKey, redirectUri];
  if (values.every((item) => !item)) return { configured: false, message: WECHAT_OPEN_NOT_CONFIGURED };
  if (values.some((item) => !item)) return { configured: false, message: WECHAT_OPEN_INCOMPLETE };
  if (encodingAesKey.length !== 43) return { configured: false, message: WECHAT_OPEN_BAD_AES };
  let redirect: URL;
  try {
    redirect = new URL(redirectUri);
  } catch {
    return { configured: false, message: WECHAT_OPEN_BAD_REDIRECT };
  }
  if (redirect.protocol !== 'https:' || redirect.username || redirect.password) {
    return { configured: false, message: WECHAT_OPEN_BAD_REDIRECT };
  }
  return {
    configured: true,
    credentials: { appId, secret, token, encodingAesKey, redirectUri },
  };
}

export function legacyMpConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(String(env.WECHAT_MP_APP_ID ?? '').trim() && String(env.WECHAT_MP_APP_SECRET ?? '').trim());
}
