import { CN_PLANS, PLANS, type ChinaPlanDefinition, type PlanDefinition } from './plans.constant';
import { proTrialActive } from './cn-pro-trial';

type TenantEntitlements = {
  plan?: string;
  plan_expires_at?: Date | string | null;
  limits?: unknown;
  settings?: unknown;
};

/**
 * 当前用户权益的唯一计算。
 * /users/me 的 tenant.plan、tenant.limits 与 /billing/subscription 的 plan、limits 都调用本函数，
 * 国内版设置页也只读这一组数字。
 *
 * 到期降级：plan_expires_at 早于或等于 now 的那一刻立即生效，不等到自然月结束，也不再沿用
 * 购买时写进 tenant.limits 的付费上限。降到免费档的五项是：平台账号数、成员席位、每月发布条数、
 * 每月 AI 令牌、存储空间。未到期时，已购订单快照覆盖档位表默认值，避免改价后改写在期订单。
 */
function planDefaults(definition: PlanDefinition | ChinaPlanDefinition) {
  const cn = definition as ChinaPlanDefinition;
  return {
    max_accounts: definition.platformLimit,
    max_members: typeof cn.memberLimit === 'number' ? cn.memberLimit : 1,
    max_publishes_monthly: definition.monthlyPostQuota,
    max_ai_tokens_monthly: definition.aiTokenQuota,
    max_storage_gb: typeof cn.storageGb === 'number' ? cn.storageGb : 1,
    max_images_monthly: typeof cn.monthlyImageQuota === 'number' ? cn.monthlyImageQuota : 0,
    max_tts_chars_monthly: typeof cn.monthlyTtsChars === 'number' ? cn.monthlyTtsChars : 0,
    max_videos_monthly: typeof cn.monthlyVideoQuota === 'number' ? cn.monthlyVideoQuota : 0,
    max_creation_points_monthly: typeof cn.monthlyCreationPoints === 'number' ? cn.monthlyCreationPoints : 0,
  };
}

function halveLimits(limits: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = { ...limits };
  for (const key of ['max_ai_tokens_monthly', 'max_images_monthly', 'max_tts_chars_monthly', 'max_videos_monthly']) {
    const value = out[key];
    if (typeof value === 'number' && value > 0) out[key] = Math.floor(value / 2);
  }
  return out;
}

/**
 * 付费档未到期：购买快照只有在比免费档更高（或为 -1 不限）时才算付费快照并覆盖档位表默认值。
 * 注册时写进 tenant.limits 的免费额度残留（不高于免费档）不能盖住付费档，否则付费用户拿到的额度
 * 与免费相同（诊断 P0-11 / N5）。档位表数字本身不在这里改。
 */
function paidLimits(
  defaults: Record<string, number>,
  stored: Record<string, number>,
  free: Record<string, number>,
) {
  const limits: Record<string, number> = { ...defaults };
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const freeValue = free[key];
    if (!(key in defaults) || value === -1 || typeof freeValue !== 'number' || value > freeValue) {
      limits[key] = value;
    }
  }
  return limits;
}

export function effectiveEntitlements(tenant: TenantEntitlements, now = Date.now()) {
  const plans = process.env.MARKET_REGION === 'global' ? PLANS : CN_PLANS;
  const expiry = tenant.plan_expires_at ? new Date(tenant.plan_expires_at).getTime() : null;
  const expired = expiry !== null && (!Number.isFinite(expiry) || expiry <= now);
  const purchasedPlan = tenant.plan ?? 'free';
  const plan = expired ? 'free' : purchasedPlan;
  const definition = plans.find(item => item.id === plan) ?? plans[0];
  const defaults = planDefaults(definition);
  const stored = (tenant.limits && typeof tenant.limits === 'object' && !Array.isArray(tenant.limits)
    ? tenant.limits
    : {}) as Record<string, number>;
  let limits: Record<string, number> = expired
    ? { ...defaults }
    : definition.id === plans[0].id
      ? { ...defaults, ...stored }
      : paidLimits(defaults, stored, planDefaults(plans[0]));
  const trial = proTrialActive(tenant.limits, now);
  if ((plan === 'free' || expired) && trial.active && process.env.MARKET_REGION !== 'global') {
    const pro = CN_PLANS.find((item) => item.id === 'pro') ?? plans[0];
    limits = halveLimits(planDefaults(pro));
  }
  return { plan, purchasedPlan, expired, limits, trial: trial.active, trialExpiresAt: trial.expiresAt };
}
