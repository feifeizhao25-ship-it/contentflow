export interface EngagementSample {
  platform: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  followers: number;
  source: 'user' | 'wechat_mp';
}

export interface EngagementTakeaway {
  status: 'insufficient' | 'ready';
  message: string;
  platform?: string;
}

/** 只根据已填写的样本做比较，不调用模型，也不补造没有的数字。 */
export function engagementTakeaway(samples: readonly EngagementSample[], lang: 'zh' | 'en' = 'zh'): EngagementTakeaway {
  const usable = samples.filter((row) => row.views > 0 && row.platform.trim());
  if (usable.length < 3) return { status: 'insufficient', message: lang === 'en' ? 'Not enough samples' : '样本不足' };
  const best = [...usable].sort((a, b) => (b.saves / b.views) - (a.saves / a.views))[0];
  return {
    status: 'ready',
    message: lang === 'en' ? `Highest save rate this week: ${best.platform}` : `本周收藏率最高的平台是${best.platform}`,
    platform: best.platform,
  };
}

export function sourceLabel(source: string): string {
  if (source === 'wechat_mp') return '公众号接口';
  if (source === 'user') return '用户填写';
  return '来源未标明';
}
