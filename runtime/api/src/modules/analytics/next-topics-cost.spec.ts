import { AnalyticsService } from './analytics.service';

describe('下一篇选题 DeepSeek 调用写入 cost_ledger', () => {
  const previousKey = process.env.DEEPSEEK_API_KEY;
  beforeEach(() => { process.env.DEEPSEEK_API_KEY = 'test-deepseek-key'; });
  afterEach(() => {
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = previousKey;
  });

  it('选题建议调用模型后写入台账', async () => {
    const prisma = {
      contentStats: {
        findMany: async () => [{
          publish_task_id: 'p1',
          recorded_at: new Date('2026-12-10T02:00:00.000Z'),
          stat_time: new Date('2026-12-10T02:00:00.000Z'),
          views: 12,
          likes: 1,
          comments: 0,
          saves: 0,
          shares: 0,
          followers_gained: 0,
          publish_task: {
            completed_at: new Date('2026-12-10T02:00:00.000Z'),
            content: { id: 'c1', title: '冬季热饮' },
            platform_content: { platform: 'xhs' },
          },
        }],
      },
      costLedger: { create: jest.fn().mockResolvedValue({}) },
    };
    const ai = {
      generateText: jest.fn().mockResolvedValue({
        content: JSON.stringify({ topics: [{ title: '热饮后续', reason: '根据已回填阅读继续写同一问题。' }] }),
        provider: 'deepseek',
        model: 'deepseek-flash',
        cost_amount: 0.002,
        usage: { prompt_tokens: 30, completion_tokens: 20, total_tokens: 50 },
      }),
    };
    const service = new AnalyticsService(prisma as never, ai as never);
    const preview = await service.nextTopics('t1');
    expect(preview.engine).toBe('data');
    expect(ai.generateText).not.toHaveBeenCalled();
    const result = await service.nextTopicsDeep('t1');
    expect(result.engine).toBe('deepseek');
    expect(prisma.costLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenant_id: 't1', source: 'next_topics', tokens_used: 50, model_name: 'deepseek-flash' }),
    });
  });
});
