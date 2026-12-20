import { ComplianceCheckController } from './compliance-check.controller';
import { ComplianceService } from './compliance.service';

describe('自定义敏感词不得判定为通过', () => {
  it('命中团队自定义敏感词时 passed 为 false，并列出命中词', async () => {
    const prisma = {
      tenantComplianceSetting: { findUnique: async () => ({ pack_id: 'general' }) },
      tenantSensitiveWord: { findMany: async () => [{ word: '天字号', category: '内部', replacement: '重点项目' }] },
      activityLog: { create: async () => ({}) },
    };
    const rag = { freshnessReport: async () => ({ needsReview: false }) };
    const controller = new ComplianceCheckController(new ComplianceService(), rag as never, prisma as never);
    const result = await controller.check({ text: '内部代号天字号不能对外说', automatic: true }, { user: { tenantId: 't1', sub: 'u1' } });
    expect(result.passed).toBe(false);
    expect(result.level).toBe('violation');
    expect(result.customSensitiveWords).toContain('天字号');
    expect(result.hits.some((hit: { matchedTerms?: string[] }) => (hit.matchedTerms ?? []).includes('天字号'))).toBe(true);
  });
});
