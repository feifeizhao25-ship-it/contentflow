import { readFileSync } from 'fs';
import { join } from 'path';
import { CN_PLANS, LEGACY_CN_PLANS } from './plans.constant';
import entitlements from '../../../../web-cn/src/lib/entitlements.json';

// 2026-12-13：在售档为 免费 / 创作者 / 专业版 / 团队版。年付为月价 × 10。
describe('国内版在售档名（2026-12-13）', () => {
  it('在售档名为 免费版 / 创作者 / 专业版 / 团队版', () => {
    expect(CN_PLANS.map((p) => [p.id, p.name])).toEqual([
      ['free', '免费版'], ['creator', '创作者'], ['pro', '专业版'], ['team', '团队版'], ['enterprise', '企业定制版'],
    ]);
  });
  it('价格与 2026-12-17 决定一致', () => {
    const price = Object.fromEntries(CN_PLANS.map((p) => [p.id, [p.priceMonthlyCny, p.priceYearlyCny]]));
    expect(price).toEqual({ free: [0, 0], creator: [59, 590], pro: [99, 990], team: [299, 2990], enterprise: [null, 29990] });
  });
  it('旧订单快照档名不改写', () => {
    expect(LEGACY_CN_PLANS.find((p) => p.id === 'pro')?.name).toBe('专业版');
  });
  it('现行国内套餐的平台数和 AI 令牌是写死的正数，不从旧档的 -1 继承', () => {
    const src = readFileSync(join(__dirname, 'plans.constant.ts'), 'utf8');
    const current = src.slice(src.indexOf('export const CN_PLANS'), src.indexOf('export type PublicChinaPlan'));
    expect(current).not.toContain('LEGACY_CN_PLANS.map');
    expect(current).not.toContain('...');
    for (const plan of CN_PLANS) {
      expect(plan.platformLimit).toBeGreaterThan(0);
      expect(plan.aiTokenQuota).toBeGreaterThan(0);
    }
    const tiers = (entitlements as { tiers: Record<string, { quotas: { platformAccounts: number; monthlyAiTokens: number } }> }).tiers;
    for (const plan of CN_PLANS) {
      expect(tiers[plan.id].quotas.platformAccounts).toBe(plan.platformLimit);
      expect(tiers[plan.id].quotas.monthlyAiTokens).toBe(plan.aiTokenQuota);
    }
  });
  it('网页端权益注册表档名与 API 一致', () => {
    const names = JSON.stringify(entitlements);
    for (const n of ['"创作者"', '"专业版"', '"团队版"']) expect(names).toContain(n);
    expect(names).toContain('企业定制版');
    expect(names).not.toMatch(/"name": "企业版"/);
    expect(names).not.toContain('"商务版"');
  });
});
