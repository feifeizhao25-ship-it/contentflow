/**
 * 首页选题：只用这个用户注册时填的行业、岗位、成长阶段、省份，
 * 以及规则库里已经有的主题名（feed.ts 的 TOPICS）。对不上主题就只复述用户自己的字，不编热点。
 */
import { ProfileAnswers, TOPICS, Topic } from '../library/feed';

export interface ContentSuggestion {
  id: string;
  title: string;
  href: string;
  reason: string;
  library: 'rule-topics' | 'signup-profile';
}

export interface PendingReviewItem {
  id: string;
  title: string;
  href: string;
}

function filled(profile: ProfileAnswers): Array<[string, string]> {
  const text = (value: string | null | undefined) => (value ?? '').trim();
  return ([
    ['行业', text(profile.industry)],
    ['岗位', text(profile.jobRole)],
    ['成长阶段', text(profile.growthStage)],
    ['省份', text(profile.province)],
  ] as Array<[string, string]>).filter((pair) => pair[1].length >= 2);
}

function matchTopic(value: string): Topic | undefined {
  return TOPICS.find((topic) => topic.keywords.some((keyword) => keyword.length >= 2 && (value.includes(keyword) || keyword === value)) || value.includes(topic.name));
}

const CN_PLATFORM: Record<string, string> = {
  douyin: '抖音', xhs: '小红书', xiaohongshu: '小红书', wechat_mp: '公众号', weixin: '视频号',
  bilibili: 'B站', weibo: '微博', zhihu: '知乎', kuaishou: '快手',
};

export function suggestionsForProfile(profile: ProfileAnswers, ctx?: { platforms?: string[]; published7d?: number }): ContentSuggestion[] {
  const answers = filled(profile);
  const out: ContentSuggestion[] = [];
  if (answers.length) {
    const own = answers.map(([, value]) => value).join(' · ');
    out.push({
      id: 'profile',
      title: `按你填的资料写：${own}`,
      href: `/studio?topic=${encodeURIComponent(answers.map(([, value]) => value).join(' ').slice(0, 80))}`,
      reason: `只用你注册时填写的${answers.map(([label, value]) => `${label}「${value}」`).join('、')}`,
      library: 'signup-profile',
    });
  }
  const used = new Set<string>();
  for (const [label, value] of answers) {
    const topic = matchTopic(value);
    if (!topic || used.has(topic.id)) continue;
    used.add(topic.id);
    out.push({
      id: `topic:${topic.id}`,
      title: `规则库里和你有关的主题：${topic.name}`,
      href: `/studio?topic=${encodeURIComponent(value.slice(0, 80))}`,
      reason: `你填写的${label}「${value}」出现在规则库主题「${topic.name}」的词里`,
      library: 'rule-topics',
    });
  }
  const extras: ContentSuggestion[] = [];
  if (ctx?.platforms) {
    const names = ctx.platforms.map((platform) => CN_PLATFORM[platform] ?? platform);
    extras.push({
      id: 'platforms',
      title: names.length ? `按已绑定的平台准备：${names.join('、')}` : '还没有绑定平台',
      href: names.length ? '/publish' : '/accounts',
      reason: names.length ? `待办用的是当前绑定的 ${names.length} 个平台，不是一份写死的清单` : '账号下没有已绑定的平台',
      library: 'signup-profile',
    });
  }
  if (typeof ctx?.published7d === 'number') {
    extras.push({
      id: 'recent-publish',
      title: ctx.published7d === 0 ? '近 7 天还没有发布' : `近 7 天发布了 ${ctx.published7d} 条`,
      href: '/publish',
      reason: `最近发布记录是 ${ctx.published7d} 条，按工作区里的发布任务计数`,
      library: 'signup-profile',
    });
  }
  return [...out, ...extras].slice(0, 6);
}

/** 国际版今日说明。按角色、平台、时区和发布数各写一句，不翻译国内选题句式。 */
export function internationalTodayNotes(input: { jobRole: string; platforms: string[]; published7d: number; timezone: string }): string[] {
  const posts = input.published7d === 0
    ? 'No post was published in the last 7 days.'
    : `${input.published7d} ${input.published7d === 1 ? 'post was' : 'posts were'} published in the last 7 days.`;
  const platforms = input.platforms.length
    ? `Connected accounts: ${input.platforms.join(', ')}.`
    : 'No publishing account is connected.';
  const role = input.jobRole.trim()
    ? `Saved role on this account: ${input.jobRole.trim()}.`
    : 'No role is saved on this account.';
  return [posts, platforms, role, `The day boundary on this page is ${input.timezone}.`];
}

export function pendingItems(rows: Array<{ id?: unknown; title?: unknown }>): PendingReviewItem[] {
  const out: PendingReviewItem[] = [];
  for (const row of rows ?? []) {
    const id = typeof row?.id === 'string' ? row.id.trim() : '';
    if (!id) continue;
    const title = typeof row.title === 'string' && row.title.trim() ? row.title.trim() : '（无标题）';
    out.push({ id, title, href: '/contents?status=pending_review' });
  }
  return out.slice(0, 5);
}
