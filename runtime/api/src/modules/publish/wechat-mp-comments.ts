/** 公众号留言。未配置或接口失败时不编造留言。回复只允许所有者或管理员。 */

export interface WechatComment {
  id: string;
  content: string;
  featured: boolean;
}

const ROLES = new Set(['owner', 'admin']);

export function canManageWechatComments(role: string): boolean {
  return ROLES.has(role);
}

export async function listWechatComments(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
): Promise<{ available: true; comments: WechatComment[] } | { available: false; notice: '待配置' | '接口不可用' }> {
  const ready = Boolean(String(env.WECHAT_MP_APP_ID ?? '').trim() && String(env.WECHAT_MP_APP_SECRET ?? '').trim());
  if (!ready) return { available: false, notice: '待配置' };
  if (!fetchImpl) return { available: false, notice: '接口不可用' };
  try {
    const res = await fetchImpl('https://api.weixin.qq.com/cgi-bin/comment/list', { method: 'POST' });
    const body = await res.json() as { comment?: Array<{ user_comment_id?: string | number; content?: string; comment_type?: number }> };
    const comments = (body.comment ?? []).flatMap((item) => {
      const content = String(item.content ?? '').trim();
      if (!content) return [];
      return [{ id: String(item.user_comment_id ?? ''), content, featured: item.comment_type === 1 }];
    });
    return { available: true, comments };
  } catch {
    return { available: false, notice: '接口不可用' };
  }
}

export async function mutateWechatComment(
  action: 'feature' | 'reply',
  role: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true } | { ok: false; notice: string }> {
  if (!canManageWechatComments(role)) return { ok: false, notice: '只有所有者或管理员可以处理留言' };
  if (!String(env.WECHAT_MP_APP_ID ?? '').trim() || !String(env.WECHAT_MP_APP_SECRET ?? '').trim()) return { ok: false, notice: '待配置' };
  if (!fetchImpl) return { ok: false, notice: '接口不可用' };
  const path = action === 'feature' ? 'markelect' : 'reply/add';
  const res = await fetchImpl(`https://api.weixin.qq.com/cgi-bin/comment/${path}`, { method: 'POST' });
  if (!res.ok) return { ok: false, notice: '接口不可用' };
  return { ok: true };
}
