/**
 * P0-11 契约：付费额度必须大于免费。
 * 诊断 N5：Pro 用户 /billing/subscription 拿到 max_accounts 3、max_publishes_monthly 10、
 * max_ai_tokens_monthly 50000（国际免费档数字），而 /billing/plans 写 Pro 是 15 / 500 / 250 万。
 * 数据是测试桩，没有支付，也没有模型密钥；档位表数字不在本测试里改，只读。
 */
import { BillingController } from './billing.controller';
import { UserService } from '../user/user.service';
import { effectiveEntitlements } from './effective-limits';
import { CN_PLANS, PLANS } from './plans.constant';

const PAID_KEYS = ['max_accounts', 'max_publishes_monthly', 'max_ai_tokens_monthly'] as const;
const TABLE_KEY: Record<(typeof PAID_KEYS)[number], 'platformLimit' | 'monthlyPostQuota' | 'aiTokenQuota'> = {
  max_accounts: 'platformLimit',
  max_publishes_monthly: 'monthlyPostQuota',
  max_ai_tokens_monthly: 'aiTokenQuota',
};

/** 注册时 AuthService.freeLimits() 写进 tenant.limits 的免费额度。 */
function signupLimits(region: 'cn' | 'global') {
  const free = region === 'global' ? PLANS[0] : CN_PLANS[0];
  return {
    max_accounts: free.platformLimit,
    max_members: 1,
    max_publishes_monthly: free.monthlyPostQuota,
    max_ai_tokens_monthly: 50000,
    max_storage_gb: 1,
  };
}

function prismaFor(tenant: Record<string, unknown>) {
  return {
    user: { findUnique: jest.fn(async () => ({ id: 'u', tenant: { id: 't', usage_stats: {}, ...tenant } })) },
    tenant: { findUnique: jest.fn(async () => ({ id: 't', usage_stats: {}, ...tenant })) },
    platformAccount: { count: jest.fn(async () => 0) },
    usageMeter: { findFirst: jest.fn(async () => ({ ai_tokens: 0 })) },
  };
}

async function withRegion<T>(region: 'cn' | 'global', fn: () => Promise<T> | T): Promise<T> {
  const previous = process.env.MARKET_REGION;
  process.env.MARKET_REGION = region;
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env.MARKET_REGION;
    else process.env.MARKET_REGION = previous;
  }
}

async function both(region: 'cn' | 'global', tenant: Record<string, unknown>) {
  return withRegion(region, async () => {
    const prisma = prismaFor(tenant);
    const me: any = await new UserService(prisma as any).findById('u');
    const sub: any = await new BillingController(prisma as any, {} as any).getSubscription({ user: { tenantId: 't' } });
    return { me: me.tenant, sub };
  });
}

function greaterThanFree(value: number, freeValue: number) {
  return value === -1 || value > freeValue;
}

describe('付费额度必须大于免费（档位表，只读）', () => {
  for (const [region, plans] of [['global', PLANS], ['cn', CN_PLANS]] as const) {
    const free = plans[0];
    for (const plan of plans.slice(1)) {
      it(`${region} ${plan.id}：账号数、每月发布、每月 AI 令牌都大于免费档`, () => {
        for (const key of PAID_KEYS) {
          const field = TABLE_KEY[key];
          expect({ key, ok: greaterThanFree((plan as any)[field], (free as any)[field]) }).toEqual({ key, ok: true });
        }
      });
    }
  }
});

describe('付费额度必须大于免费（订阅接口）', () => {
  it('国际 Pro，tenant.limits 仍是注册时的免费额度：/billing/subscription 与 /users/me 都按 Pro 下发 15 / 500 / 2500000', async () => {
    const { me, sub } = await both('global', {
      plan: 'pro',
      plan_expires_at: '2099-01-01T00:00:00Z',
      limits: signupLimits('global'),
    });
    expect(sub.plan).toBe('pro');
    expect(sub.limits.max_accounts).toBe(15);
    expect(sub.limits.max_publishes_monthly).toBe(500);
    expect(sub.limits.max_ai_tokens_monthly).toBe(2500000);
    for (const key of PAID_KEYS) expect(me.limits[key]).toBe(sub.limits[key]);
  });

  it('国内个人版，tenant.limits 仍是注册时的免费额度：按个人版下发 10 / 200 / 2500000', async () => {
    const { me, sub } = await both('cn', {
      plan: 'pro',
      plan_expires_at: '2099-01-01T00:00:00Z',
      limits: signupLimits('cn'),
    });
    expect(sub.plan).toBe('pro');
    expect(sub.limits.max_accounts).toBe(10);
    expect(sub.limits.max_publishes_monthly).toBe(200);
    expect(sub.limits.max_ai_tokens_monthly).toBe(2500000);
    for (const key of PAID_KEYS) expect(me.limits[key]).toBe(sub.limits[key]);
  });

  for (const [region, plans] of [['global', PLANS], ['cn', CN_PLANS]] as const) {
    for (const plan of plans.slice(1)) {
      it(`${region} ${plan.id} 未到期：下发的三项额度都大于免费档下发值`, async () => {
        const paid = await withRegion(region, () => effectiveEntitlements({
          plan: plan.id, plan_expires_at: '2099-01-01T00:00:00Z', limits: signupLimits(region),
        }));
        const free = await withRegion(region, () => effectiveEntitlements({ plan: 'free', limits: signupLimits(region) }));
        for (const key of PAID_KEYS) {
          expect({ key, ok: greaterThanFree(paid.limits[key], free.limits[key]) }).toEqual({ key, ok: true });
        }
      });
    }
  }

  it('购买快照（高于免费档）仍覆盖档位表默认值；到期仍回落免费档', () => {
    const snap = { max_accounts: 12, max_publishes_monthly: 450, max_ai_tokens_monthly: 2000000 };
    const live = effectiveEntitlements({ plan: 'pro', plan_expires_at: '2099-01-01T00:00:00Z', limits: snap });
    expect(live.limits).toMatchObject(snap);
    const gone = effectiveEntitlements({ plan: 'pro', plan_expires_at: '2020-01-01T00:00:00Z', limits: snap });
    expect(gone.plan).toBe('free');
    expect(gone.limits.max_publishes_monthly).toBeLessThan(450);
  });
});
