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
});
