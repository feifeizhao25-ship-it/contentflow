/**
 * 「今天先做什么」：只用这个账号自己的真实数据（内容、发布任务、已绑定账号、素材、增长目标）算出来。
 * 纯函数，同样的输入得到同样的结果；不编数字，没有数据就如实说没有。
 *
 * 全量 UI 测试 I-10：首页卡片七天零变化（资料库卡片被「全部待审核」的闸门挡住是故意的，没有放开），
 * 国际版没有任何每日内容。这里补的是第三类信号——账号自己的活动，随用户操作而变。
 */
export type Lang = 'zh' | 'en';

export interface TodaySignals {
  accounts: number;
  platforms: string[];
  content_7d: number;
  drafts: number;
  pending_review: number;
  approved_unpublished: number;
  published_7d: number;
  failed_7d: number;
  scheduled_upcoming: number;
  materials: number;
  active_goals: number;
  /** 近 7 天生成成功、但内容库还没有新稿时大于 0。 */
  generated_unsaved?: number;
}

export interface NextStep {
  id: 'connect_account' | 'fix_failed' | 'review_content' | 'publish_approved' | 'manual_waiting' | 'create_content' | 'set_goal' | 'keep_going' | 'no_publishes';
  title: string;
  description: string;
  href: string;
  reason: string;
}

const HREF: Record<Lang, Record<string, string>> = {
  zh: { accounts: '/accounts', publish: '/publish', contents: '/contents', create: '/studio', growth: '/analytics#growth-goal' },
  en: { accounts: '/accounts', publish: '/publishing', contents: '/library', create: '/create', growth: '/create' },
};

const T = {
  zh: {
    connect_account: ['先绑定一个发布账号', '还没有绑定任何平台账号，内容写好了也无处发布。', '你的账号下还没有已绑定的平台账号'],
    fix_failed: (n: number) => [`有 ${n} 条发布失败，先处理`, '打开发布列表看失败原因，修正后可以重试。', `近 7 天有 ${n} 条发布任务失败`],
    review_content: (n: number) => [`有 ${n} 条内容等待审核`, '审核通过后才能发布。', `你有 ${n} 条内容处于待审核`],
    publish_approved: (n: number) => [`有 ${n} 条已通过审核、还没发布`, '选择平台和时间发布。', `你有 ${n} 条内容已通过审核但还没有发布任务`],
    manual_waiting: (n: number) => [`有 ${n} 条待你手动发出`, '打开排期，复制文案后到平台发布。', `有 ${n} 条手动发布任务还没完成`],
    no_publishes: ['近 7 天还没有发布', '有内容也不要写成节奏不错。先去发出或写出一条。', '近 7 天发布数是 0'],
    create_content: ['近 7 天还没有新内容，写一条吧', '从一个话题开始，AI 生成的内容会带“AI 生成”标识。', '近 7 天你没有创建新内容'],
    set_goal: ['设一个增长目标', '有目标才能看到进度。', '你还没有进行中的增长目标'],
    keep_going: (n: number) => ['节奏不错，继续保持', `近 7 天已发布 ${n} 条。`, `近 7 天你已发布 ${n} 条，没有待处理事项`],
  },
  en: {
    connect_account: ['Connect a publishing account first', 'No platform account is connected yet, so finished content has nowhere to go.', 'Your workspace has no connected platform account'],
    fix_failed: (n: number) => [`${n} failed publish${n > 1 ? 'es' : ''} to fix`, 'Open the publish list, read the failure reason, fix it and retry.', `${n} publish task${n > 1 ? 's' : ''} failed in the last 7 days`],
    review_content: (n: number) => [`${n} item${n > 1 ? 's' : ''} waiting for review`, 'Content must be approved before it can be published.', `You have ${n} item${n > 1 ? 's' : ''} in pending review`],
    publish_approved: (n: number) => [`${n} approved item${n > 1 ? 's' : ''} not published yet`, 'Pick a platform and a time to publish.', `You have ${n} approved item${n > 1 ? 's' : ''} with no publish task`],
    manual_waiting: (n: number) => [`${n} post${n > 1 ? 's are' : ' is'} waiting for you to publish by hand`, 'Open the calendar, copy the text, and post it on the platform.', `${n} manual publish task${n > 1 ? 's are' : ' is'} still waiting`],
    no_publishes: ['Nothing went out in the last 7 days', 'Zero published posts is not a good rhythm. Write or publish one.', 'Published count for the last 7 days is 0'],
    create_content: ['No new content in the last 7 days. Write one?', 'Start from a topic; AI-generated drafts carry an AI label.', 'You created no content in the last 7 days'],
    set_goal: ['Set a growth goal', 'A goal lets you see progress.', 'You have no active growth goal'],
    keep_going: (n: number) => ['Nice rhythm. Keep going.', `${n} published in the last 7 days.`, `You published ${n} in the last 7 days and nothing is waiting`],
  },
} as const;

export interface TodayProfileHint {
  industry?: string;
  jobRole?: string;
  platforms?: string;
  planLabel?: string;
}

function profileBits(hint?: TodayProfileHint): string[] {
  return [
    hint?.industry ? `行业「${hint.industry}」` : '',
    hint?.jobRole ? `岗位「${hint.jobRole}」` : '',
    hint?.platforms ? `平台「${hint.platforms}」` : '',
    hint?.planLabel ? `套餐「${hint.planLabel}」` : '',
  ].filter(Boolean);
}

/** 第 1 天还没有保存稿件时，按注册画像和「生成了但没保存」分开写，避免五个画像同一句。 */
function zhCreateStep(s: TodaySignals, hint?: TodayProfileHint): readonly string[] {
  const bits = profileBits(hint);
  const basis = bits.length ? `依据你填的${bits.join('、')}` : '近 7 天你没有保存新内容';
  if ((s.generated_unsaved ?? 0) > 0) {
    return [
      bits.length ? `先保存这篇，再按${bits[0]}往下写` : '先把刚生成的文案保存下来',
      '创作页里已经有生成结果，还没写进内容库。保存后才算近 7 天的新内容。AI 生成的内容会带“AI 生成”标识。',
      basis,
    ];
  }
  if (bits.length) {
    return [
      `按你的${bits[0]}写一条`,
      '近 7 天还没有保存的新内容。从一个和你资料有关的话题开始，AI 生成的内容会带“AI 生成”标识。',
      basis,
    ];
  }
  return T.zh.create_content;
}

/** 优先级固定：先解决阻塞（没账号 > 发布失败 > 待审核 > 已通过未发布），再创作，最后目标。 */
export function nextStep(s: TodaySignals, lang: Lang, goalsEnabled: boolean, opts?: { bindingAvailable?: boolean; profile?: TodayProfileHint }): NextStep {
  const t = T[lang];
  const mk = (id: NextStep['id'], v: readonly string[], href: string): NextStep => ({ id, title: v[0], description: v[1], reason: v[2], href });
  const h = HREF[lang];
  // 第3轮实测：平台授权未开通时网页无法完成绑定，这条阻塞项 7 天都排第一。授权不可用时不再占主卡片，改由 bindingHint 给一行小提示。
  if (s.accounts === 0 && opts?.bindingAvailable !== false) return mk('connect_account', t.connect_account, h.accounts);
  if (s.failed_7d > 0) return mk('fix_failed', t.fix_failed(s.failed_7d), h.publish);
  if (s.pending_review > 0) return mk('review_content', t.review_content(s.pending_review), h.contents);
  if (s.approved_unpublished > 0) return mk('publish_approved', t.publish_approved(s.approved_unpublished), h.publish);
  if (s.scheduled_upcoming > 0) return mk('manual_waiting', t.manual_waiting(s.scheduled_upcoming), h.publish);
  if (s.content_7d === 0) return mk('create_content', lang === 'zh' ? zhCreateStep(s, opts?.profile) : t.create_content, h.create);
  if (goalsEnabled && s.active_goals === 0) return mk('set_goal', t.set_goal, h.growth);
  if (s.published_7d <= 0) return mk('no_publishes', t.no_publishes, h.publish);
  return mk('keep_going', t.keep_going(s.published_7d), h.create);
}

/** 平台授权未开通、账号下也没有已绑定平台时的常驻小提示（降级显示，不占「今天先做什么」主卡片）。 */
export function bindingHint(s: TodaySignals, lang: Lang, bindingAvailable: boolean): { title: string; href: string } | null {
  if (s.accounts > 0 || bindingAvailable) return null;
  return lang === 'zh'
    ? { title: '平台授权暂未开通：写好的内容可在「发布」里用手动发布，复制文案到平台发出。', href: '/publish' }
    : { title: 'Platform connections are not available yet. Use manual publishing from the publish page.', href: '/publishing' };
}

/** 账号绑定是否可用：CN_PLATFORM_BINDING_ENABLED=1 才算开通（真实平台授权需主人决定开通，默认关闭）。 */
export function platformBindingAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.CN_PLATFORM_BINDING_ENABLED ?? '').trim() === '1';
}
