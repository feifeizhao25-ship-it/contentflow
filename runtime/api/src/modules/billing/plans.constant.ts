// 订阅套餐定义 — 代码侧唯一事实源（CN 与 INT 分开定义，文档以本文件为准回写）。
// platformLimit / monthlyPostQuota 为 -1 表示不限(仅国际 Enterprise 定制档)。
export interface PlanDefinition {
  id: 'free' | 'starter' | 'pro' | 'team' | 'enterprise';
  name: string;
  priceMonthlyUsd: number | null; // null = 定制报价
  platformLimit: number;
  monthlyPostQuota: number;
  aiTokenQuota: number;
  custom: boolean;
  features: string[];
}

export interface ChinaPlanDefinition {
  /** 批1：额度口径确认状态。unconfirmed=推算值、未经负责人确认，对外展示必须带说明，不得冒充已承诺额度 */
  quotaStatus?: 'confirmed' | 'unconfirmed';
  memberLimit?: number;
  storageGb?: number;
  id: 'free' | 'creator' | 'pro' | 'team' | 'enterprise';
  name: string;
  priceMonthlyCny: number | null;
  priceYearlyCny: number | null;
  platformLimit: number;
  monthlyPostQuota: number;
  aiTokenQuota: number;
  /** 每月 AI 图片张数。0 表示该档不提供。 */
  monthlyImageQuota?: number;
  /** 每月朗读汉字数。0 表示该档不提供。 */
  monthlyTtsChars?: number;
  /** 每月 AI 视频条数。大于 0 只表示配额字段；视频服务未开通时仍不可生成。 */
  monthlyVideoQuota?: number;
  /** 每月创作点。5 秒 AI 视频片段按点扣费；未配置视频模型时不能生成。 */
  monthlyCreationPoints?: number;
  videoLaunch?: 'none' | 'coming_soon';
  approvalWorkflow?: boolean;
  custom: boolean;
  features: string[];
}

// 历史人民币套餐，只用于已创建且无快照的旧订单。
export const LEGACY_CN_PLANS: ChinaPlanDefinition[] = [
  {
    id: 'free', name: '免费版', priceMonthlyCny: 0, priceYearlyCny: 0,
    platformLimit: 3, monthlyPostQuota: 30, aiTokenQuota: 50000, custom: false,
    features: ['3个平台账号', '每月30条发布', '每月5万AI令牌'],
  },
  {
    id: 'pro', name: '专业版', priceMonthlyCny: 128, priceYearlyCny: 1280,
    platformLimit: 10, monthlyPostQuota: 500, aiTokenQuota: 2500000, custom: false,
    features: ['10个平台账号', '每月500条发布', '每月250万AI令牌'],
  },
  {
    id: 'team', name: '团队版', priceMonthlyCny: 699, priceYearlyCny: 6990,
    platformLimit: 30, monthlyPostQuota: 2000, aiTokenQuota: 10000000, custom: false,
    features: ['30个平台账号', '团队协作与审批', '每月1000万AI令牌'],
  },
  {
    id: 'enterprise', name: '企业版', priceMonthlyCny: null, priceYearlyCny: null,
    platformLimit: -1, monthlyPostQuota: -1, aiTokenQuota: -1, custom: true,
    features: ['按工作区和账号规模报价', '操作审计', '专属支持与私有化选项'],
  },
];

// 2026-12-13 主人批准的在售档。年付 = 月价 × 10（送 2 个月）。
// 账号数、月发布、AI 令牌沿用已有档位数字做映射，不新造这三项。
// 创作者 ¥59 与专业版 ¥99：专业版与旧「个人版」同价，沿用其 10 账号 / 200 发布 / 250 万令牌；
// 创作者离旧个人版更近（差 40）而不是免费（差 59），但这三项已给专业版，创作者同样沿用旧个人版这三项，图片和朗读按新决定区分。
// 团队 ¥299 与旧个人版、旧团队版等距（都差 200）。因本档要求多席位和审批，映射到旧团队版：30 账号 / 1000 发布 / 1000 万令牌 / 5 席。
// 旧 ¥1999 商务版退出在售目录，已付款订单仍走 LEGACY_CN_PLANS 或下单快照。
export const CN_PLAN_VERSION = '2026-12-17';
/** 团队版增购席位。只展示价格，不在这里扣款。 */
export const CN_EXTRA_SEAT_MONTHLY_CNY = 49;
/** 企业定制版年起价。在线不能开通，联系商务。 */
export const CN_ENTERPRISE_YEARLY_CNY = 29990;
/** 创作点增购包。展示用，购买仍走现有模拟支付，不新增真实扣款。 */
export const CN_CREATION_POINT_PACKS = [
  { id: 'points-150', priceCny: 30, points: 150 },
  { id: 'points-550', priceCny: 98, points: 550 },
  { id: 'points-1800', priceCny: 298, points: 1800 },
] as const;
export const CN_PLANS: ChinaPlanDefinition[] = [
  {
    id: 'free', name: '免费版', priceMonthlyCny: 0, priceYearlyCny: 0,
    memberLimit: 1, storageGb: 1,
    platformLimit: 1, monthlyPostQuota: 5, aiTokenQuota: 50000,
    monthlyImageQuota: 0, monthlyTtsChars: 0, monthlyVideoQuota: 0, monthlyCreationPoints: 0, videoLaunch: 'none',
    approvalWorkflow: false,
    custom: false,
    features: ['最多1个平台账号', '每月5条发布', '每月5万AI令牌', '不含 AI 图片与朗读', '成员1人'],
  },
  {
    id: 'creator', name: '创作者', priceMonthlyCny: 59, priceYearlyCny: 590,
    memberLimit: 1, storageGb: 5,
    platformLimit: 10, monthlyPostQuota: 200, aiTokenQuota: 2500000,
    monthlyImageQuota: 60, monthlyTtsChars: 30000, monthlyVideoQuota: 0, monthlyCreationPoints: 0, videoLaunch: 'none',
    approvalWorkflow: false,
    custom: false,
    features: ['最多10个平台账号', '每月200条发布', '每月250万AI令牌', 'AI 图片 60 张/月', '朗读 3 万汉字/月', '没有 AI 视频', '成员1人'],
  },
  {
    id: 'pro', name: '专业版', priceMonthlyCny: 99, priceYearlyCny: 990,
    memberLimit: 1, storageGb: 5,
    platformLimit: 20, monthlyPostQuota: 500, aiTokenQuota: 4000000,
    monthlyImageQuota: 120, monthlyTtsChars: 60000, monthlyVideoQuota: 0, monthlyCreationPoints: 30, videoLaunch: 'coming_soon',
    approvalWorkflow: false,
    custom: false,
    features: ['最多20个平台账号', '每月500篇发布', '每月400万AI令牌', 'AI 图片 120 张/月', '朗读 6 万汉字/月', '30 创作点/月', 'MiniMax 短视频按创作点计费，最长 20 秒', '成员1人'],
  },
  {
    id: 'team', name: '团队版', priceMonthlyCny: 299, priceYearlyCny: 2990,
    memberLimit: 5, storageGb: 50,
    platformLimit: 30, monthlyPostQuota: 1000, aiTokenQuota: 10000000,
    monthlyImageQuota: 500, monthlyTtsChars: 200000, monthlyVideoQuota: 0, monthlyCreationPoints: 100, videoLaunch: 'coming_soon',
    approvalWorkflow: true,
    custom: false,
    features: ['最多30个平台账号', '每月1000条发布', '每月1000万AI令牌', 'AI 图片 500 张/月', '朗读 20 万汉字/月', '100 创作点/月', '成员5人', '增购席位 ¥49/人/月', '团队协作与审批'],
  },
  {
    id: 'enterprise', name: '企业定制版', priceMonthlyCny: null, priceYearlyCny: CN_ENTERPRISE_YEARLY_CNY,
    quotaStatus: 'unconfirmed',
    memberLimit: 20, storageGb: 50,
    platformLimit: 30, monthlyPostQuota: 1000, aiTokenQuota: 10000000,
    monthlyImageQuota: 500, monthlyTtsChars: 200000, monthlyVideoQuota: 0, monthlyCreationPoints: 100, videoLaunch: 'coming_soon',
    approvalWorkflow: true,
    custom: true,
    features: ['联系商务确认额度与服务范围', '数字人口播为企业定制版专属，尚未开通'],
  },
];

/** 年付月数：月价 × 10，相当于送 2 个月。 */
export const CN_YEARLY_MONTHS = 10;

export function yearlyPriceCny(monthly: number): number {
  return monthly * CN_YEARLY_MONTHS;
}

/** 定价页、落地页、套餐卡共用这一句。额度未确认时不能改字，也不能当成承诺。 */
export const UNCONFIRMED_QUOTA_NOTE = 'AI 令牌额度、发布条数与平台账号上限待确认，确认前不构成承诺';

export type PublicChinaPlan = Omit<ChinaPlanDefinition, 'aiTokenQuota' | 'platformLimit' | 'monthlyPostQuota'> & {
  aiTokenQuota: number | null;
  platformLimit: number | null;
  monthlyPostQuota: number | null;
  quotaNote?: string;
};

/** 给定价接口和页面的国内套餐。未确认额度不带具体数字。 */
export function presentChinaPlan(plan: ChinaPlanDefinition): PublicChinaPlan {
  if (plan.quotaStatus !== 'unconfirmed') return plan;
  return {
    ...plan,
    aiTokenQuota: null,
    platformLimit: null,
    monthlyPostQuota: null,
    features: plan.features.map((feature) => (/\d/.test(feature) ? '发布额度待确认' : feature)),
    quotaNote: UNCONFIRMED_QUOTA_NOTE,
  };
}

export const PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    priceMonthlyUsd: 0,
    platformLimit: 3,
    monthlyPostQuota: 10,
    aiTokenQuota: 50000,
    custom: false,
    features: ['3 platform accounts', '10 posts per month', '50K AI tokens per month'],
  },
  {
    id: 'starter',
    name: 'Starter',
    priceMonthlyUsd: 29,
    platformLimit: 5,
    monthlyPostQuota: 100,
    aiTokenQuota: 500000,
    custom: false,
    features: ['5 platform accounts', '100 posts per month', '500K AI tokens per month'],
  },
  {
    id: 'pro',
    name: 'Pro',
    priceMonthlyUsd: 99,
    platformLimit: 15,
    monthlyPostQuota: 500,
    aiTokenQuota: 2500000,
    custom: false,
    features: ['15 platform accounts', '500 posts per month', '2.5M AI tokens per month'],
  },
  {
    id: 'team',
    name: 'Team',
    priceMonthlyUsd: 299,
    platformLimit: 30,
    monthlyPostQuota: 2000,
    aiTokenQuota: 10000000,
    custom: false,
    features: ['30 platform accounts', '2000 posts per month', '10M AI tokens per month'],
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    priceMonthlyUsd: null,
    platformLimit: -1,
    monthlyPostQuota: -1,
    aiTokenQuota: -1,
    custom: true,
    features: ['Custom platform and volume limits', 'API access', 'Dedicated support'],
  },
];
