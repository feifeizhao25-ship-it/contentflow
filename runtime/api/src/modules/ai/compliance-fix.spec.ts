import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { ComplianceCheckController } from './compliance-check.controller';
import { ComplianceService } from './compliance.service';
import {
  applyLocalComplianceFix,
  suggestionsForHit,
  suggestionsForText,
  textRewriteConfigured,
  writeComplianceRecheck,
} from './compliance-fix';

const KEYS = [
  'FENFAXIA_DEEPSEEK_API_KEY',
  'DEEPSEEK_API_KEY',
  'FENFAXIA_DASHSCOPE_API_KEY',
  'DASHSCOPE_API_KEY',
  'QWEN_API_KEY',
  'FENFAXIA_ARK_API_KEY',
  'ARK_API_KEY',
];

describe('compliance one-click fix', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    delete process.env.MARKET_REGION;
  });

  afterEach(() => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('replaces absolute terms locally, keeps 最佳实践, and never marks the basis verified', () => {
    const text = '这是国家级最佳方案，也是最佳实践。';
    const before = evaluateDomesticContent(text);
    const art9 = before.hits.find((hit) => hit.ruleId === 'CN-AD-ART9-3');
    expect(art9).toBeTruthy();
    const suggestions = suggestionsForHit(art9!);
    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    expect(suggestions.length).toBeLessThanOrEqual(3);
    expect(suggestions.every((item) => item.kind === 'local')).toBe(true);
    expect(suggestions.every((item) => item.basisStatus === '待审核')).toBe(true);
    expect(JSON.stringify(suggestions)).not.toContain('已核验');
    const first = suggestions.find((item) => item.action === 'delete-term');
    expect(first?.clauseName).toContain('广告法');
    expect(first?.sourceUrl).toMatch(/^https:/);
    expect(first?.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}/);

    const applied = applyLocalComplianceFix(text, first!.id);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.text).toContain('最佳实践');
    expect(applied.text).not.toContain('国家级');

    const second = applied.suggestions.find((item) => item.matchedText === '最佳' && item.action === 'delete-term');
    expect(second).toBeTruthy();
    const cleared = applyLocalComplianceFix(applied.text, second!.id);
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.text).toContain('最佳实践');
    expect(cleared.after.hits.some((hit) => hit.ruleId === 'CN-AD-ART9-3')).toBe(false);
  });

  it('offers an AI option only for complex hits, and reports unconfigured without charging', async () => {
    expect(textRewriteConfigured({})).toBe(false);
    expect(textRewriteConfigured({ DEEPSEEK_API_KEY: 'present' })).toBe(true);
    const packed = suggestionsForText('这个群在组织赌博');
    const ai = packed.suggestions.find((item) => item.kind === 'ai');
    expect(ai).toBeTruthy();
    const allowance = { withReservation: jest.fn() };
    const controller = new ComplianceCheckController(new ComplianceService(), { freshnessReport: async () => ({ needsReview: false }) } as any, undefined, allowance as any, { generateText: jest.fn() } as any);
    const out = await controller.aiRewrite({ text: '这个群在组织赌博', suggestionId: ai!.id, requestId: 'rewrite-test-1' }, { user: { tenantId: 'tenant-a', sub: 'user-a' } });
    expect(out).toEqual({ available: false, notice: '待配置', chargedTokens: 0 });
    expect(allowance.withReservation).not.toHaveBeenCalled();
  });

  it('writes a review record for the tenant that owns the content and not for another tenant', async () => {
    const store = {
      activityLog: { create: jest.fn().mockResolvedValue({ id: 'log' }) },
      content: { findFirst: jest.fn().mockImplementation(async ({ where }: { where: { id: string; tenant_id: string } }) => (
        where.tenant_id === 'tenant-a' && where.id === '11111111-1111-4111-8111-111111111111' ? { id: where.id } : null
      )) },
      reviewLog: { create: jest.fn().mockResolvedValue({ id: 'review' }) },
    };
    const suggestion = suggestionsForText('国家级活动').suggestions[0];
    const owned = await writeComplianceRecheck(store, {
      tenantId: 'tenant-a',
      userId: 'user-a',
      contentId: '11111111-1111-4111-8111-111111111111',
      suggestion,
      beforeLevel: 'violation',
      afterLevel: 'clear',
      ruleSetVersion: 'cn-test',
    });
    expect(owned).toEqual({ written: true, reviewLog: true });
    expect(store.content.findFirst).toHaveBeenCalledWith({ where: { id: '11111111-1111-4111-8111-111111111111', tenant_id: 'tenant-a' }, select: { id: true } });

    store.reviewLog.create.mockClear();
    const foreign = await writeComplianceRecheck(store, {
      tenantId: 'tenant-b',
      userId: 'user-b',
      contentId: '11111111-1111-4111-8111-111111111111',
      suggestion,
      beforeLevel: 'violation',
      afterLevel: 'clear',
      ruleSetVersion: 'cn-test',
    });
    expect(foreign.reviewLog).toBe(false);
    expect(store.reviewLog.create).not.toHaveBeenCalled();
  });

  it('apply-fix rechecks and records without a model call', async () => {
    const store = {
      activityLog: { create: jest.fn().mockResolvedValue({ id: 'log' }) },
      content: { findFirst: jest.fn().mockResolvedValue(null) },
      reviewLog: { create: jest.fn() },
    };
    const controller = new ComplianceCheckController(
      new ComplianceService(),
      { freshnessReport: async () => ({ needsReview: true }) } as any,
      store as any,
    );
    const text = '这是国家级方案。';
    const suggestion = suggestionsForText(text).suggestions.find((item) => item.action === 'delete-term');
    const out = await controller.applyFix({ text, suggestionId: suggestion!.id }, { user: { tenantId: 'tenant-a', sub: 'user-a' } });
    expect(out.text).not.toContain('国家级');
    expect(out.chargedTokens).toBe(0);
    expect(out.check.level).not.toBe('violation');
    expect(out.record).toEqual({ written: true, reviewLog: false });
    expect(store.activityLog.create).toHaveBeenCalled();
    expect(JSON.stringify(out.check.suggestions)).not.toContain('已核验');
  });
});
