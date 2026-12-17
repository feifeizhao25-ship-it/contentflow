import { Test, TestingModule } from '@nestjs/testing';
import { chinaMonthPeriod } from '../../common/china-period';
import { PrismaService } from '../../database/prisma.service';
import { currentUsageStats, TenantService } from '../tenant/tenant.service';
import { BadRequestException } from '@nestjs/common';
import { AiUsageConsumedError, ResourceType, UsageService, costLedgerSource } from './usage.service';

describe('UsageService', () => {
  let service: UsageService;
  const meter = {
    id: 'meter_1',
    tenant_id: 'tenant_1',
    period: '2026-07',
    ai_tokens: 0,
    image_count: 0,
    video_count: 0,
    publish_count: 0,
    storage_mb: 0,
  };
  const prisma = {
    usageMeter: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
    },
    costLedger: { create: jest.fn() },
    tenant: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
    prisma.usageMeter.findFirst.mockResolvedValue(meter);
    prisma.usageMeter.update.mockResolvedValue(meter);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsageService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(UsageService);
  });

  it('increments the selected usage meter field', async () => {
    await service.trackUsage('tenant_1', ResourceType.PUBLISHES, 2);
    expect(prisma.usageMeter.upsert).toHaveBeenCalledWith({
      where: { tenant_id_period: { tenant_id: 'tenant_1', period: expect.any(String) } },
      create: { tenant_id: 'tenant_1', period: expect.any(String), publish_count: 2 },
      update: { publish_count: { increment: 2 } },
    });
  });

  it('records token cost details', async () => {
    await service.trackUsage('tenant_1', ResourceType.TOKENS, 1000, {
      refId: 'request_1',
    });
    expect(prisma.costLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenant_id: 'tenant_1',
        tokens_used: 1000,
        ref_id: 'request_1',
      }),
    });
    // 不再写没有出处的「每千 token 0.002 美元」估算金额
    expect(prisma.costLedger.create.mock.calls[0][0].data.cost_est_usd).toBe(0);
  });

  it.each([-1, 0.5, NaN, Infinity, 2147483648])('rejects invalid amount %s before writes', async (amount) => {
    await expect(service.trackUsage('tenant_1', ResourceType.TOKENS, amount)).rejects.toThrow(RangeError);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('marks compliance-blocked ledger rows and still commits the hold', async () => {
    expect(costLedgerSource('compliance_blocked')).toBe('compliance_blocked');
    expect(costLedgerSource('success')).toBe('ai');
    const produced = {
      tokens: 12,
      generation: {
        userId: 'u',
        generationType: 'content_pack',
        inputParams: {},
        status: 'compliance_blocked',
        modelName: 'deepseek-chat',
        costAmount: 0.01,
        tokensInput: 8,
        tokensOutput: 4,
      },
      response: { success: false },
    };
    jest.spyOn(service, 'reserveAiTokens').mockResolvedValue({ action: 'reserved', reservationId: 'r1' });
    const save = jest.spyOn(service as unknown as { saveAiSettlementWithRetry: () => Promise<void> }, 'saveAiSettlementWithRetry').mockResolvedValue(undefined);
    const commit = jest.spyOn(service, 'commitAiReservation').mockResolvedValue({ generationId: 'g', response: {}, chargedTokens: 12 });
    const release = jest.spyOn(service, 'releaseAiReservation').mockResolvedValue({ released: true });
    const cause = new BadRequestException({ code: 'CONTENT_COMPLIANCE_BLOCKED', message: '未通过发布前合规检查' });
    await expect(service.withAiHold(
      { tenantId: 'tenant_1', holdTokens: 100, kind: 'content_pack', idempotencyKey: 'k' },
      async () => { throw new AiUsageConsumedError(produced, cause); },
    )).rejects.toBe(cause);
    expect(save).toHaveBeenCalled();
    expect(commit).toHaveBeenCalledWith('r1');
    expect(release).not.toHaveBeenCalled();
  });

  it('does not write zero usage', async () => {
    await service.trackUsage('tenant_1', ResourceType.TOKENS, 0);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects the entire batch before writing if any amount is invalid', async () => {
    await expect(service.trackUsageBatch('tenant_1', { image_count: 1, ai_tokens: -1 })).rejects.toThrow(RangeError);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('treats a missing monthly meter as zero without creating one', async () => {
    prisma.usageMeter.findFirst.mockResolvedValueOnce(null);
    prisma.tenant.findUnique.mockResolvedValue({ limits: { max_ai_tokens_monthly: 100 } });
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS)).resolves.toBe(true);
    expect(prisma.usageMeter.create).not.toHaveBeenCalled();
    expect(prisma.usageMeter.upsert).not.toHaveBeenCalled();
  });

  it('allows usage below the tenant limit and rejects usage at the limit', async () => {
    const period = chinaMonthPeriod();
    prisma.usageMeter.findFirst.mockResolvedValue({ ...meter, publish_count: 0 });
    prisma.tenant.findUnique
      .mockResolvedValueOnce({
        limits: { max_publishes_monthly: 10 },
        usage_stats: { publishes_this_month: 9, publishes_period: period },
      })
      .mockResolvedValueOnce({
        limits: { max_publishes_monthly: 10 },
        usage_stats: { publishes_this_month: 10, publishes_period: period },
      });

    await expect(
      service.checkQuota('tenant_1', ResourceType.PUBLISHES),
    ).resolves.toBe(true);
    await expect(
      service.checkQuota('tenant_1', ResourceType.PUBLISHES),
    ).resolves.toBe(false);
  });

  it('agrees with the tenant counter shown as 本月发布 after a publish', async () => {
    const period = chinaMonthPeriod();
    const row: {
      plan: string;
      plan_expires_at: null;
      limits: Record<string, never>;
      usage_stats: { publishes_this_month: number; publishes_period: string };
    } = {
      plan: 'free',
      plan_expires_at: null,
      limits: {},
      usage_stats: { publishes_this_month: 0, publishes_period: period },
    };
    const shared = {
      tenant: {
        findUnique: jest.fn(async () => JSON.parse(JSON.stringify(row))),
        update: jest.fn(async ({ data }: { data: { usage_stats: typeof row.usage_stats } }) => {
          row.usage_stats = data.usage_stats;
          return row;
        }),
      },
      usageMeter: {
        findFirst: jest.fn(async () => ({ ...meter, publish_count: 0 })),
      },
    };
    const usage = new UsageService(shared as never);
    const tenants = new TenantService(shared as never);

    // PublishService records a publish with TenantService.incrementUsage(..., 'publish').
    await tenants.incrementUsage('tenant_1', 'publish', 1);
    const shown = currentUsageStats(row.usage_stats).publishes_this_month;
    expect(shown).toBe(1);
    expect(await usage.checkQuota('tenant_1', ResourceType.PUBLISHES)).toBe(
      await tenants.checkQuota('tenant_1', 'publish', 1),
    );

    let published = 1;
    while (await tenants.checkQuota('tenant_1', 'publish', 1)) {
      await tenants.incrementUsage('tenant_1', 'publish', 1);
      published += 1;
      expect(published).toBeLessThan(1000);
    }

    expect(currentUsageStats(row.usage_stats).publishes_this_month).toBe(published);
    expect((await shared.usageMeter.findFirst()).publish_count).toBe(0);
    expect(await usage.checkQuota('tenant_1', ResourceType.PUBLISHES)).toBe(false);
    expect(await tenants.checkQuota('tenant_1', 'publish', 1)).toBe(false);
  });

  it('compares AI token usage with a token limit, not a call-count limit', async () => {
    prisma.tenant.findUnique.mockResolvedValue({
      limits: { max_ai_tokens_monthly: 50000 },
    });
    prisma.usageMeter.findFirst
      .mockResolvedValueOnce({ ...meter, ai_tokens: 49999 })
      .mockResolvedValueOnce({ ...meter, ai_tokens: 50000 });

    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS)).resolves.toBe(true);
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS)).resolves.toBe(false);
  });

  it.each([[2499, false], [2500, true], [2501, true]])('image generation with %s tokens remaining is allowed=%s', async (remaining, allowed) => {
    prisma.tenant.findUnique.mockResolvedValue({ limits: { max_ai_tokens_monthly: 50000 } });
    prisma.usageMeter.findFirst.mockResolvedValue({ ...meter, ai_tokens: 50000 - remaining });
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS, 2500)).resolves.toBe(allowed);
  });

  it('counts reserved tokens against the monthly allowance', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ limits: { max_ai_tokens_monthly: 50000 } });
    prisma.usageMeter.findFirst.mockResolvedValue({ ...meter, ai_tokens: 1000, ai_tokens_reserved: 48000 });
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS, 1000)).resolves.toBe(true);
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS, 1001)).resolves.toBe(false);
  });

  it('allows fixed image cost for an unlimited plan', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ limits: { max_ai_tokens_monthly: -1 } });
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS, 2500)).resolves.toBe(true);
  });

  it('converts legacy AI call limits during tenant migration', async () => {
    prisma.tenant.findUnique.mockResolvedValue({
      limits: { max_ai_calls_monthly: 20 },
    });
    prisma.usageMeter.findFirst.mockResolvedValue({ ...meter, ai_tokens: 49999 });
    await expect(service.checkQuota('tenant_1', ResourceType.TOKENS)).resolves.toBe(true);
  });
});
