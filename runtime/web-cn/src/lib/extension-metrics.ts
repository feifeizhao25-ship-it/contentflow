/**
 * 浏览器助手回传的本页可见指标。网页只转发用户确认过的数字，不含平台登录信息。
 */
export interface ExtensionMetricsPayload {
    taskId: string;
    platform?: string;
    pageUrl?: string;
    views?: number | null;
    likes?: number | null;
    comments?: number | null;
    saves?: number | null;
    shares?: number | null;
    followers?: number | null;
}

const FORBIDDEN = ['cookie', 'cookies', 'session', 'token', 'password', 'authorization'];

export function sanitizeExtensionMetrics(raw: unknown): ExtensionMetricsPayload {
    const input = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    for (const key of Object.keys(input)) {
        if (FORBIDDEN.includes(key.toLowerCase())) {
            throw new Error('回传内容不能包含登录信息');
        }
    }
    const taskId = String(input.taskId || '').trim();
    if (!taskId) throw new Error('请填写已发布任务编号');
    const count = (value: unknown) => {
        if (value == null || value === '') return 0;
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0) throw new Error('指标必须是非负整数');
        return n;
    };
    return {
        taskId,
        platform: String(input.platform || '').trim(),
        pageUrl: String(input.pageUrl || '').trim(),
        views: count(input.views),
        likes: count(input.likes),
        comments: count(input.comments),
        saves: count(input.saves),
        shares: count(input.shares),
        followers: count(input.followers),
    };
}
