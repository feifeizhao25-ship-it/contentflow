/** 只用已导入的真实记录做复盘和下一篇选题，不调用模型，也不编造播放。 */
import { platformLabelZh } from '../../common/platform-label';

export interface ReviewRecord {
  title: string;
  platform: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  publishedAt: Date | string | null;
}

export interface NextTopicCard {
  title: string;
  reason: string;
  platform: string;
  platformName: string;
  sourceTitle: string;
  views: number;
  interactions: number;
  studioPath: string;
}

function interactions(row: ReviewRecord): number {
  return row.likes + row.comments + row.saves + row.shares;
}

function hourOf(value: Date | string | null): number | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' }).format(date));
}

export function studioHandoffPath(topic: string, platform: string, context: string): string {
  const params = new URLSearchParams();
  params.set('topic', topic.slice(0, 200));
  if (platform && platform !== 'generic') params.set('platform', platform);
  if (context) params.set('fromAnalytics', '1');
  if (context) params.set('perf', context.slice(0, 300));
  return `/studio?${params.toString()}`;
}

export function buildReviewLoop(records: ReviewRecord[]) {
  if (!records.length) {
    return {
      available: false,
      notice: '还没有导入平台导出数据。请先上传抖音、小红书、公众号等后台导出的表格，系统只根据真实数字复盘。',
      topTopics: [] as Array<{ title: string; platform: string; platformName: string; views: number; interactions: number }>,
      weakPatterns: [] as Array<{ title: string; reason: string }>,
      bestHours: { available: false, notice: '带发布时间的记录不足，暂不给出时段建议。', hours: [] as Array<{ hour: number; views: number; posts: number }> },
      topics: [] as NextTopicCard[],
    };
  }
  const ranked = [...records].sort((a, b) => b.views - a.views || interactions(b) - interactions(a));
  const topTopics = ranked.slice(0, 5).map((row) => ({
    title: row.title,
    platform: row.platform,
    platformName: platformLabelZh(row.platform),
    views: row.views,
    interactions: interactions(row),
  }));
  const avgViews = records.reduce((sum, row) => sum + row.views, 0) / records.length;
  const weakPatterns = ranked
    .filter((row) => row.views < avgViews && records.length >= 3)
    .slice(-3)
    .reverse()
    .map((row) => ({
      title: row.title,
      reason: `这篇在${platformLabelZh(row.platform)}的阅读或播放为 ${row.views}，低于已导入作品的平均 ${Math.round(avgViews)}。`,
    }));
  const dated = records.filter((row) => hourOf(row.publishedAt) != null);
  const hourBuckets = new Map<number, { hour: number; views: number; posts: number }>();
  for (const row of dated) {
    const hour = hourOf(row.publishedAt);
    if (hour == null) continue;
    const bucket = hourBuckets.get(hour) ?? { hour, views: 0, posts: 0 };
    bucket.views += row.views;
    bucket.posts += 1;
    hourBuckets.set(hour, bucket);
  }
  const bestHours = dated.length >= 5
    ? {
        available: true,
        notice: `依据 ${dated.length} 条带发布时间的真实记录，按北京时间比较各小时阅读或播放。`,
        hours: [...hourBuckets.values()].sort((a, b) => b.views - a.views).slice(0, 3),
      }
    : { available: false, notice: '带发布时间的记录不足 5 条，暂不给出时段建议。', hours: [] as Array<{ hour: number; views: number; posts: number }> };

  const topics: NextTopicCard[] = ranked.slice(0, 3).map((row) => {
    const platformName = platformLabelZh(row.platform);
    const title = `${row.title}：接着讲读者还在问的问题`;
    const reason = `根据已导入数据，「${row.title}」在${platformName}的阅读或播放为 ${row.views}，互动 ${interactions(row)}。下一篇可围绕同一问题补充新例子，不编造未出现的数字。`;
    const context = `${platformName}阅读或播放${row.views}，点赞${row.likes}，评论${row.comments}，收藏${row.saves}，分享${row.shares}`;
    return {
      title,
      reason,
      platform: row.platform,
      platformName,
      sourceTitle: row.title,
      views: row.views,
      interactions: interactions(row),
      studioPath: studioHandoffPath(title, row.platform, context),
    };
  });

  return {
    available: true,
    notice: '以下复盘和选题只根据你导入的真实平台数据整理。',
    topTopics,
    weakPatterns,
    bestHours,
    topics,
  };
}
