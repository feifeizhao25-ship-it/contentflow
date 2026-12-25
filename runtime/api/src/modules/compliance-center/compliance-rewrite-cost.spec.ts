import { ComplianceCenterService } from './compliance-center.service';

describe('合规改写 DeepSeek 调用写入 cost_ledger', () => {
  const previousKey = process.env.DEEPSEEK_API_KEY;
  beforeEach(() => { process.env.DEEPSEEK_API_KEY = 'test-deepseek-key'; });
  afterEach(() => {
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = previousKey;
  });

  it('改写调用模型后写入台账', async () => {
    const prisma = {
      tenantComplianceSetting: { findUnique: async () => ({ pack_id: 'general' }) },
      tenantSensitiveWord: { findMany: async () => [] },
      costLedger: { create: jest.fn().mockResolvedValue({}) },
    };
    const ai = {
      generateText: jest.fn().mockResolvedValue({
        content: '这是较为合适的具体说法。',
        provider: 'deepseek',
        model: 'deepseek-flash',
        cost_amount: 0.003,
        usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60 },
      }),
    };
    const service = new ComplianceCenterService(prisma as never, ai as never);
    const preview = await service.rewritePreview('t1', '这是最好的具体说法。');
    expect(preview.engine).toBe('deepseek');
    expect(prisma.costLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenant_id: 't1', source: 'compliance_rewrite', tokens_used: 60, model_name: 'deepseek-flash' }),
    });
  });

  it('模型若把绝对值改成相对值，后处理会恢复学术用词', async () => {
    const prisma = {
      tenantComplianceSetting: { findUnique: async () => ({ pack_id: 'education' }) },
      tenantSensitiveWord: { findMany: async () => [] },
      costLedger: { create: jest.fn().mockResolvedValue({}) },
    };
    const ai = {
      generateText: jest.fn().mockResolvedValue({
        content: '请计算数学中相对值，课程相对提分。',
        provider: 'deepseek',
        model: 'deepseek-flash',
        cost_amount: 0.003,
        usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60 },
      }),
    };
    const service = new ComplianceCenterService(prisma as never, ai as never);
    const preview = await service.rewritePreview('t1', '请计算数学绝对值，课程绝对提分。');
    expect(preview.rewritten).toContain('绝对值');
    expect(preview.rewritten).not.toContain('相对值');
    expect(preview.rewritten).not.toContain('绝对提分');
  });

  it('模型若留下自定义敏感词前缀，后处理会清干净', async () => {
    const prisma = {
      tenantComplianceSetting: { findUnique: async () => ({ pack_id: 'general' }) },
      tenantSensitiveWord: { findMany: async () => [{ word: '深度测试禁用词Omega', category: '自定义', replacement: '合规表达Alpha' }] },
      costLedger: { create: jest.fn().mockResolvedValue({}) },
    };
    const ai = {
      generateText: jest.fn().mockResolvedValue({
        content: '请勿使用深度测试合规表达Alpha继续宣传。',
        provider: 'deepseek',
        model: 'deepseek-flash',
        cost_amount: 0.003,
        usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60 },
      }),
    };
    const service = new ComplianceCenterService(prisma as never, ai as never);
    const preview = await service.rewritePreview('t1', '请勿使用深度测试禁用词Omega继续宣传。');
    expect(preview.rewritten).not.toContain('深度测试禁用词Omega');
    expect(preview.rewritten).not.toContain('深度测试');
  });
});
