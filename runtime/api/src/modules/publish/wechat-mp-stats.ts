/** 公众号图文统计。没配 AppID/Secret 时不请求微信，调用方改为人工回填。 */

export interface WechatStatRow {
  views: number;
  shares: number;
  followers: number;
}

export function wechatStatsConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(String(env.WECHAT_MP_APP_ID ?? '').trim() && String(env.WECHAT_MP_APP_SECRET ?? '').trim());
}

export async function pullWechatArticleStats(
  input: { msgDataId?: string },
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
): Promise<{ available: true; row: WechatStatRow } | { available: false; notice: '待配置' | '接口不可用' }> {
  if (!wechatStatsConfigured(env)) return { available: false, notice: '待配置' };
  if (!fetchImpl || !String(input.msgDataId ?? '').trim()) return { available: false, notice: '接口不可用' };
  try {
    const tokenRes = await fetchImpl('https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential');
    const tokenJson = await tokenRes.json() as { access_token?: string };
    if (!tokenJson.access_token) return { available: false, notice: '接口不可用' };
    const statRes = await fetchImpl('https://api.weixin.qq.com/datacube/getarticletotal', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msg_data_id: input.msgDataId }),
    });
    const body = await statRes.json() as { list?: Array<{ int_page_read_count?: number; share_count?: number; add_to_fav_user?: number }> };
    const first = body.list?.[0];
    if (!first) return { available: false, notice: '接口不可用' };
    return {
      available: true,
      row: {
        views: Number(first.int_page_read_count) || 0,
        shares: Number(first.share_count) || 0,
        followers: Number(first.add_to_fav_user) || 0,
      },
    };
  } catch {
    return { available: false, notice: '接口不可用' };
  }
}
