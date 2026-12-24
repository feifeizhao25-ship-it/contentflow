import { BadRequestException } from '@nestjs/common';
import { CN_PLANS, yearlyPriceCny } from './plans.constant';
import { assertMonthlyCount, planMediaCaps, videoLaunchBlocked, IMAGE_QUOTA_MESSAGE, IMAGE_NOT_INCLUDED_MESSAGE, imageQuotaNotice, TTS_QUOTA_MESSAGE } from './cn-media-quota';
import { UsageService } from '../system/usage.service';

describe('国内会员媒体额度', () => {
  it('在售价格是 0 / 59 / 99 / 299，年付为月价的 10 倍', () => {
    expect(CN_PLANS.map((plan) => [plan.id, plan.priceMonthlyCny, plan.priceYearlyCny])).toEqual([
      ['free', 0, 0],
      ['creator', 59, 590],
      ['pro', 99, 990],
      ['team', 299, 2990],
      ['enterprise', null, 29990],
    ]);
    for (const plan of CN_PLANS) {
      if (plan.priceMonthlyCny) expect(plan.priceYearlyCny).toBe(yearlyPriceCny(plan.priceMonthlyCny));
    }
    expect(CN_PLANS.map((plan) => plan.priceMonthlyCny)).not.toEqual(expect.arrayContaining([499, 1999]));
  });

  it('创作者、专业版、团队版的图片和朗读额度按批准数字执行', () => {
    expect(planMediaCaps('creator')).toMatchObject({ images: 60, ttsChars: 30000, videos: 0, videoLaunch: 'none' });
    expect(planMediaCaps('pro')).toMatchObject({ images: 120, ttsChars: 60000, videos: 0, creationPoints: 30, videoLaunch: 'coming_soon' });
    expect(planMediaCaps('team')).toMatchObject({ images: 500, ttsChars: 200000, videos: 0, creationPoints: 100 });
    expect(planMediaCaps('free').images).toBe(0);
  });

  it('超出月度张数会拦住，视频接口固定返回即将上线', () => {
    expect(() => assertMonthlyCount(60, 1, 60, IMAGE_QUOTA_MESSAGE)).toThrow(BadRequestException);
    expect(() => assertMonthlyCount(59, 1, 60, IMAGE_QUOTA_MESSAGE)).not.toThrow();
    expect(videoLaunchBlocked().message).toContain('创作点');
    expect(imageQuotaNotice(0)).toBe(IMAGE_NOT_INCLUDED_MESSAGE);
    expect(imageQuotaNotice(60)).toBe(IMAGE_QUOTA_MESSAGE);
  });

  it('朗读汉字按月计入工作区，超出创作者的 3 万字会被拒绝', async () => {
    const tenant = { id: 't', plan: 'creator', limits: {}, usage_stats: {} as Record<string, unknown> };
    const prisma = {
      tenant: {
        findUnique: jest.fn(async () => tenant),
        update: jest.fn(async ({ data }: { data: { usage_stats: Record<string, unknown> } }) => {
          tenant.usage_stats = data.usage_stats;
          return tenant;
        }),
      },
    };
    const usage = new UsageService(prisma as never);
    await usage.consumeTtsChars('t', 100);
    await expect(usage.consumeTtsChars('t', 30000, false)).rejects.toThrow(TTS_QUOTA_MESSAGE);
    expect(prisma.tenant.update).toHaveBeenCalledTimes(1);
  });

  it('团队版打开审批，专业版视频配额字段存在但不开放生成', () => {
    expect(CN_PLANS.find((plan) => plan.id === 'team')?.approvalWorkflow).toBe(true);
    expect(CN_PLANS.find((plan) => plan.id === 'pro')?.monthlyCreationPoints).toBe(30);
    expect(CN_PLANS.find((plan) => plan.id === 'pro')?.videoLaunch).toBe('coming_soon');
  });
});
