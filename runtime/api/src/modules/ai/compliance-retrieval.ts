/**
 * 合规资料检索（国内版）：替换原来的「主题字符串包含资料主题」+「按文件名取前 5 条」。
 * 原做法的问题：用户主题（如「秋天的读书笔记」）几乎不会字面包含资料主题（如「AI标识」），
 * 导致 AI 标识、一稿多发等对所有生成内容都适用的资料，即使审核通过也选不中；
 * 平台写法不统一（xhs / 小红书）也会漏选。
 * 新做法（离线、确定性、不调用模型）：
 *  1 平台别名归一，平台专属资料只在选中该平台时进入；
 *  2 「普遍适用」主题（AI 标识、生成合成、多渠道分发）对每次生成都必选；
 *  3 其余资料用 BM25（字二元组，标题加权）+ 主题词扩展打分，过下限才进入；
 *  4 必选在前，其余按分数，最多 limit 条。
 * 只决定「选哪几条」，资料是否可引用（审核、时效、来源白名单）仍由 RagPolicyService 判定。
 */
import { BM25Index } from '../library/bm25';

export interface RankableSource {
  id: string;
  source_name: string;
  source_tier?: string;
  platforms: string[];
  topics: string[];
  content: string;
}

export const PLATFORM_ALIASES: Record<string, string[]> = {
  xhs: ['xhs', '小红书', 'xiaohongshu', 'rednote'],
  douyin: ['douyin', '抖音'],
  bilibili: ['bilibili', 'b站', '哔哩哔哩'],
  wechat_mp: ['wechat_mp', '公众号', '微信公众号', '微信公众平台'],
  weixin: ['weixin', '视频号', '微信视频号'],
  weibo: ['weibo', '微博'],
  zhihu: ['zhihu', '知乎'],
  kuaishou: ['kuaishou', '快手'],
};

export function canonicalPlatform(value: string): string {
  const v = String(value ?? '').trim().toLowerCase();
  for (const [key, aliases] of Object.entries(PLATFORM_ALIASES)) if (aliases.includes(v)) return key;
  return v;
}

/** 每条 AI 生成并多平台分发的内容都适用的主题。 */
export const UNIVERSAL_TOPICS = ['AI标识', '生成合成', '多渠道分发', '同质化'];

/** 用户主题里的口语说法 → 资料主题词。只做召回扩展，不改资料内容。 */
export const TOPIC_EXPANSION: Array<{ match: RegExp; add: string }> = [
  { match: /带货|种草|好物|测评|评测|购物车|购物链接|推广|合作|广告|探店|团购|优惠/, add: '广告 可识别 推销商品 购物链接 显著标明广告' },
  { match: /短剧|微短剧|剧集|连续剧/, add: '微短剧 备案 发行许可' },
  { match: /医生|医师|律师|教师|专家|人设|身份|卖惨|弱势|豪门|风水|改运/, add: '虚假人设 编造人设 虚假营销 仿冒' },
  { match: /标题|爆款|吸睛|震惊/, add: '夸张标题 内容与标题严重不符' },
  { match: /数字人|换脸|声音|配音|克隆|仿冒/, add: 'AI 仿冒 深度合成 显式标识 声音' },
  { match: /封面|配图|图片|海报|视频/, add: '图片 视频 显式标识 文字提示' },
  { match: /保健|药|医疗|治疗|养生/, add: '医疗 药品 保健食品 广告' },
];

export function expandQuery(topic: string, platforms: string[]): string {
  const t = String(topic ?? '');
  const extra = TOPIC_EXPANSION.filter((rule) => rule.match.test(t)).map((rule) => rule.add);
  const names = platforms.map(canonicalPlatform).flatMap((p) => PLATFORM_ALIASES[p] ?? [p]);
  return [t, ...extra, ...names].join(' ');
}

export interface RankOptions { limit?: number; minScore?: number }

export function rankPolicySources<T extends RankableSource>(records: T[], platforms: string[] = [], topic = '', options: RankOptions = {}): T[] {
  const limit = options.limit ?? 5;
  const minScore = options.minScore ?? 1.5;
  const chosen = new Set(platforms.map(canonicalPlatform));
  const eligible = records.filter((record) => {
    const own = (record.platforms ?? []).map(canonicalPlatform);
    return own.includes('all') || own.some((p) => chosen.has(p));
  });
  if (!eligible.length) return [];
  const universal = (record: T) => (record.topics ?? []).some((value) => value === 'all' || UNIVERSAL_TOPICS.includes(value));
  const index = new BM25Index(eligible.map((record) => ({ heading: [record.source_name, ...(record.topics ?? [])].join(' '), content: record.content ?? '' })));
  const scores = new Map<number, number>();
  for (const hit of index.query(expandQuery(topic, platforms), eligible.length)) scores.set(hit.index, hit.score);
  const tierRank = (record: T) => ({ S: 0, A: 1, B: 2 } as Record<string, number>)[String(record.source_tier ?? '')] ?? 3;
  const literal = (record: T) => (record.topics ?? []).some((value) => !!value && String(topic ?? '').includes(value));
  const rows = eligible.map((record, i) => ({ record, i, must: universal(record), score: (scores.get(i) ?? 0) + (literal(record) ? minScore : 0), platformSpecific: !(record.platforms ?? []).map(canonicalPlatform).includes('all') }));
  const picked = rows
    .filter((row) => row.must || row.score >= minScore || (row.platformSpecific && row.score > 0))
    .sort((a, b) => Number(b.must) - Number(a.must) || b.score - a.score || tierRank(a.record) - tierRank(b.record) || a.record.id.localeCompare(b.record.id));
  return picked.slice(0, limit).map((row) => row.record);
}

/** 原来的选法，只用于评测对照。 */
export function legacySelect<T extends RankableSource>(records: T[], platforms: string[] = [], topic = ''): T[] {
  const normalized = new Set(platforms.map((value) => value.toLowerCase()));
  return records.filter((record) => {
    const platformMatch = record.platforms.includes('all') || record.platforms.some((value) => normalized.has(value.toLowerCase()));
    const topicMatch = record.topics.includes('all') || record.topics.some((value) => topic.includes(value));
    return platformMatch && topicMatch;
  }).slice(0, 5);
}
