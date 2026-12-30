/** 浏览器助手回传的本页可见指标。只接受结构化数字，拒绝任何登录态字段。 */

const FORBIDDEN_KEYS = ['cookie', 'cookies', 'session', 'token', 'password', 'authorization', 'localstorage'];

export interface MetricsReturnInput {
  taskId?: unknown;
  platform?: unknown;
  pageUrl?: unknown;
  views?: unknown;
  likes?: unknown;
  comments?: unknown;
  saves?: unknown;
  shares?: unknown;
  followers?: unknown;
  source?: unknown;
}

export function rejectSecretFields(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  for (const key of Object.keys(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.includes(key.toLowerCase())) {
      throw new Error('回传内容不能包含登录信息或会话字段');
    }
  }
}

function optionalCount(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) {
    throw new Error('请填写非负整数');
  }
  return n;
}

export function normalizeMetricsReturn(raw: unknown): {
  taskId: string;
  platform: string;
  pageUrl: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  followers: number;
} {
  rejectSecretFields(raw);
  const input = (raw && typeof raw === 'object' ? raw : {}) as MetricsReturnInput;
  const taskId = String(input.taskId ?? '').trim();
  if (!taskId) throw new Error('请填写已发布任务编号');
  const pageUrl = String(input.pageUrl ?? '').trim();
  if (pageUrl) {
    let parsed: URL;
    try { parsed = new URL(pageUrl); } catch { throw new Error('作品或数据页链接格式不正确'); }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('作品或数据页链接格式不正确');
    }
  }
  const views = optionalCount(input.views) ?? 0;
  const likes = optionalCount(input.likes) ?? 0;
  const comments = optionalCount(input.comments) ?? 0;
  const saves = optionalCount(input.saves) ?? 0;
  const shares = optionalCount(input.shares) ?? 0;
  const followers = optionalCount(input.followers) ?? 0;
  if (views + likes + comments + saves + shares + followers <= 0) {
    throw new Error('请至少回传一项大于 0 的真实指标');
  }
  return {
    taskId,
    platform: String(input.platform ?? '').trim(),
    pageUrl,
    views,
    likes,
    comments,
    saves,
    shares,
    followers,
  };
}
