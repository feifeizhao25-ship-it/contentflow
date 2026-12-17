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

/**
 * 每日写作角度（第3轮实测：选题建议整周不变）。只是写法角度，不是热点、不是数据；按日期轮换，同一天同一用户结果相同。
 */
export const DAILY_ANGLES: ReadonlyArray<{ id: string; name: string; hint: string }> = [
  { id: 'faq', name: '回答一个顾客最常问的问题', hint: '把最近被问得最多的一个问题写清楚' },
  { id: 'mistakes', name: '讲三个常见误区', hint: '写清楚误区是什么、为什么错、应该怎么做' },
  { id: 'checklist', name: '做一份实用清单', hint: '用 5 条以内的清单，方便收藏' },
  { id: 'behind', name: '分享一段幕后过程', hint: '拍或写一个真实的工作步骤' },
  { id: 'compare', name: '做一次客观对比', hint: '两种做法各写优缺点，不贬低同行' },
  { id: 'case', name: '复盘一个真实案例', hint: '只写你自己经历过、能核实的细节' },
  { id: 'season', name: '结合这个季节写一条', hint: '写本月和你行业相关的实际变化' },
];

function dayIndex(day?: string): number {
  const t = day ? Date.parse(day + 'T00:00:00Z') : NaN;
  return Number.isFinite(t) ? Math.floor(t / 86_400_000) : 0;
}

const PLAN_LABEL: Record<string, string> = {
  free: '免费版', starter: '入门版', creator: '创作者', pro: '专业版', team: '团队版', enterprise: '商务版',
};

export function suggestionsForProfile(profile: ProfileAnswers, ctx?: { platforms?: string[]; chosenPlatforms?: string; published7d?: number; day?: string; lastContent?: { title: string; daysAgo: number } | null; bindingAvailable?: boolean; plan?: string; personaAudience?: string; personaTone?: string }): ContentSuggestion[] {
  const answers = filled(profile);
  const out: ContentSuggestion[] = [];
  if (answers.length) {
    const own = answers.map(([, value]) => value).join(' · ');
    out.push({
      id: 'profile',
      title: `按你填的资料写：${own}`,
      href: `/studio?topic=${encodeURIComponent(answers.map(([, value]) => value).join(' ').slice(0, 80))}`,
      reason: `只用你注册时填写的${answers.map(([label, value]) => `${label}「${value}」`).join('、')}${PLAN_LABEL[String(ctx?.plan ?? '')] ? `。当前套餐是「${PLAN_LABEL[String(ctx?.plan ?? '')]}」` : ''}`,
      library: 'signup-profile',
    });
  }
  const personaBits = [ctx?.personaAudience ? `受众「${ctx.personaAudience}」` : '', ctx?.personaTone ? `语气「${ctx.personaTone}」` : ''].filter(Boolean);
  if (personaBits.length) {
    out.push({
      id: 'persona',
      title: `依据你的人设：${personaBits.join('，')}`,
      href: '/studio',
      reason: '依据你保存的人设。生成时选了这个人设，也会写进提示词',
      library: 'signup-profile',
    });
  }
  const subject = answers.length ? answers[0][1] : '';
  if (ctx?.day) {
    const idx = dayIndex(ctx.day);
    // 同一天不同用户也错开：用资料文字长度做偏移，保证可复现、不随机。
    const offset = answers.map(([, v]) => v).join('').length;
    const angle = DAILY_ANGLES[(idx + offset) % DAILY_ANGLES.length];
    out.push({
      id: 'daily:' + angle.id,
      title: subject ? '今日角度：' + subject + ' · ' + angle.name : '今日角度：' + angle.name,
      href: '/studio?topic=' + encodeURIComponent(((subject ? subject + ' ' : '') + angle.name).slice(0, 80)),
      reason: angle.hint + '（按日期轮换的写作角度，' + ctx.day + '）',
      library: 'signup-profile',
    });
  }
  if (ctx?.lastContent && ctx.lastContent.title) {
    const d = ctx.lastContent.daysAgo;
    out.push({
      id: 'continue',
      title: '接着写：「' + ctx.lastContent.title.slice(0, 30) + '」的续篇',
      href: '/studio?topic=' + encodeURIComponent(ctx.lastContent.title.slice(0, 80)),
      reason: d <= 0 ? '你今天写过这条内容' : '你 ' + d + ' 天前写过这条内容' + (d >= 3 ? '，离开几天了，可以接着上次的话题' : ''),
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
  if (ctx?.chosenPlatforms) {
    extras.push({
      id: 'chosen-platforms',
      title: `依据你填写的平台：${ctx.chosenPlatforms}`,
      href: '/studio',
      reason: '依据你在三个问题里填写的发布平台，不是已经绑定的账号',
      library: 'signup-profile',
    });
  }
  if (ctx?.platforms) {
    const names = ctx.platforms.map((platform) => CN_PLATFORM[platform] ?? platform);
    extras.push({
      id: 'platforms',
      title: names.length ? `按已绑定的平台准备：${names.join('、')}` : (ctx.bindingAvailable === false ? '用手动发布把内容发出去' : '还没有绑定平台'),
      href: names.length ? '/publish' : (ctx.bindingAvailable === false ? '/publish' : '/accounts'),
      reason: names.length ? `待办用的是当前绑定的 ${names.length} 个平台，不是一份写死的清单` : (ctx.bindingAvailable === false ? '平台授权暂未开通，可复制文案到平台手动发布' : '账号下没有已绑定的平台'),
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

const TEAM_ROLE: Record<string, string> = { owner: '所有者', admin: '管理员', editor: '编辑', viewer: '查看者' };
const TEAM_ACTION: Record<string, string> = {
  'team.member_removed': '移除了成员',
  'team.member_added': '变更了成员',
  submit: '提交了审核',
  'content.submit': '提交了审核',
  approve: '通过了审核',
  reject: '驳回了内容',
  self_confirm: '自行确认可以发布',
  'content.annotation': '添加了批注',
  'content.created': '写了一篇内容',
  'publish.created': '创建了发布任务',
  'publish.manual_done': '记下了手动发布',
  'engagement.recorded': '填写了互动数据',
  'compliance.check': '做了合规检查',
};

export interface TeamHome {
  pending_review: number;
  pending: PendingReviewItem[];
  members: Array<{ name: string; role: string }>;
  activity: Array<{ id: string; text: string }>;
}

/** 团队版首页：待审核、在职成员、最近操作。名字和动作只来自已保存的记录。 */
export function buildTeamHome(input: {
  pendingCount: number;
  pending: Array<{ id?: unknown; title?: unknown }>;
  members: Array<{ name?: unknown; role?: unknown }>;
  activity: Array<{ id?: unknown; action?: unknown; user_name?: unknown; detail?: unknown; platform?: unknown }>;
}): TeamHome {
  const pending = pendingItems(input.pending);
  const members = (input.members ?? []).slice(0, 8).map((row) => {
    const name = typeof row?.name === 'string' && row.name.trim() ? row.name.trim() : '未命名成员';
    const role = TEAM_ROLE[String(row?.role ?? '')] ?? '';
    return { name, role };
  });
  const activity = (input.activity ?? []).slice(0, 5).flatMap((row) => {
    const id = typeof row?.id === 'string' ? row.id : '';
    if (!id) return [];
    const action = TEAM_ACTION[String(row?.action ?? '')] ?? '记录了一条操作';
    const platform = typeof row?.platform === 'string' ? row.platform.trim() : '';
    const named = platform ? `${action}（${platform}）` : action;
    const name = typeof row?.user_name === 'string' ? row.user_name.trim() : '';
    const detail = typeof row?.detail === 'string' ? row.detail.trim().slice(0, 40) : '';
    const who = name ? `${name} ${named}` : named;
    return [{ id, text: detail ? `${who}：${detail}` : who }];
  });
  return { pending_review: input.pendingCount, pending, members, activity };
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
