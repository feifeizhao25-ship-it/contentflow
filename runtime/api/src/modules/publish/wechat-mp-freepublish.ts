/** 微信公众号 freepublish。没配企业主体认证时不能代发。密钥只从环境变量读，不写进仓库。 */

export const WECHAT_MP_AUTH_HINT = '需企业主体并完成公众号认证';
export const WECHAT_FREEPUBLISH_URL = 'https://api.weixin.qq.com/cgi-bin/freepublish/submit';

export function wechatMpCredentials(env: NodeJS.ProcessEnv = process.env): { appId: string } | null {
  const appId = String(env.WECHAT_MP_APP_ID ?? '').trim();
  const appSecret = String(env.WECHAT_MP_APP_SECRET ?? '').trim();
  if (!appId || !appSecret) return null;
  return { appId };
}

export function wechatMpReady(env: NodeJS.ProcessEnv = process.env): { ready: boolean; hint: string } {
  return wechatMpCredentials(env)
    ? { ready: true, hint: '公众号已配置，发布走 freepublish。' }
    : { ready: false, hint: WECHAT_MP_AUTH_HINT };
}

/**
 * 有 AppId 和 AppSecret 时才请求微信接口。没有草稿 media_id 时不假装已经发出。
 * 返回值里不包含密钥。
 */
export async function submitWechatFreePublish(
  input: { mediaId?: string },
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; publishId: string } | { ok: false; message: string }> {
  const appId = String(env.WECHAT_MP_APP_ID ?? '').trim();
  const appSecret = String(env.WECHAT_MP_APP_SECRET ?? '').trim();
  if (!appId || !appSecret) return { ok: false, message: WECHAT_MP_AUTH_HINT };
  const mediaId = String(input.mediaId ?? '').trim();
  if (!mediaId) return { ok: false, message: '公众号草稿还没有 media_id，暂时不能提交 freepublish' };
  if (!fetchImpl) return { ok: false, message: '公众号发布通道暂时不可用' };
  const tokenUrl = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`;
  const tokenRes = await fetchImpl(tokenUrl);
  const tokenJson = await tokenRes.json() as { access_token?: string };
  if (!tokenJson.access_token) return { ok: false, message: WECHAT_MP_AUTH_HINT };
  const submit = await fetchImpl(`${WECHAT_FREEPUBLISH_URL}?access_token=${encodeURIComponent(tokenJson.access_token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ media_id: mediaId }),
  });
  const body = await submit.json() as { errcode?: number; publish_id?: string; errmsg?: string };
  if (body.errcode && body.errcode !== 0) return { ok: false, message: '公众号 freepublish 没有成功，请到公众平台核对后再试' };
  if (!body.publish_id) return { ok: false, message: '公众号 freepublish 没有返回发布编号' };
  return { ok: true, publishId: body.publish_id };
}
