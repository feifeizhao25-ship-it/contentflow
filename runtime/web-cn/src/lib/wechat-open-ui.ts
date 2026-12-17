/**
 * 公众号第三方平台授权与草稿发布的前端辅助。
 * 授权地址只接受微信官方扫码页。没配凭证时用服务端的中文说明，不假装已经绑定。
 */

export const WECHAT_OPEN_SETUP_HINT =
  '微信开放平台第三方平台凭证尚未配置。请先在生产环境配置微信开放平台第三方平台凭证后再授权绑定公众号。';

export interface WechatAccountView {
  id: string;
  nickname: string;
  avatarUrl?: string | null;
  accountType?: string | null;
  authorizerAppId?: string;
  status?: string;
}

export interface WechatConnectionView {
  configured?: boolean;
  legacyReady?: boolean;
  message?: string;
  accounts?: WechatAccountView[];
}

export function isComponentLoginPage(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:'
      && parsed.hostname === 'mp.weixin.qq.com'
      && parsed.pathname === '/cgi-bin/componentloginpage'
      && parsed.searchParams.get('auth_type') === '1';
  } catch {
    return false;
  }
}

export function wechatAuthRedirect(result: { configured?: boolean; authUrl?: string | null; message?: string } | null | undefined):
  { href: string } | { message: string } {
  if (result?.configured && result.authUrl && isComponentLoginPage(result.authUrl)) return { href: result.authUrl };
  const message = result?.message && /[\u3400-\u9fff]/.test(result.message) ? result.message : WECHAT_OPEN_SETUP_HINT;
  return { message };
}

export function wechatDraftRequest(contentId: string, accountId?: string) {
  return { contentId, ...(accountId ? { accountId } : {}) };
}

export function wechatPublishRequest(contentId: string, accountId?: string, mediaId?: string) {
  return {
    contentId,
    confirmed: true as const,
    ...(accountId ? { accountId } : {}),
    ...(mediaId ? { mediaId } : {}),
  };
}

export function wechatStatusText(status: string | undefined): string {
  if (status === 'draft') return '已保存到公众号草稿箱';
  if (status === 'published') return '已提交公众号发布';
  return '公众号操作没有成功，请稍后重试';
}

export function wechatConnectionNotice(view: WechatConnectionView | null | undefined): string {
  if (!view) return WECHAT_OPEN_SETUP_HINT;
  if (view.message && /[\u3400-\u9fff]/.test(view.message)) return view.message;
  if (view.configured) return view.accounts?.length ? '' : '还没有绑定公众号。点击「授权绑定微信公众号」，用微信扫码完成授权。';
  return WECHAT_OPEN_SETUP_HINT;
}
