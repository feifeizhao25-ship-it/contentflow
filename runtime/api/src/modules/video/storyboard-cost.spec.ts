import { StoryboardService } from './storyboard.service';

describe('分镜 DeepSeek 调用写入 cost_ledger', () => {
  const previousKey = process.env.DEEPSEEK_API_KEY;
  const previousFenfaxia = process.env.FENFAXIA_DEEPSEEK_API_KEY;

  beforeEach(() => {
    process.env.DEEPSEEK_API_KEY = 'test-deepseek-key';
  });

  afterEach(() => {
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = previousKey;
    if (previousFenfaxia === undefined) delete process.env.FENFAXIA_DEEPSEEK_API_KEY;
    else process.env.FENFAXIA_DEEPSEEK_API_KEY = previousFenfaxia;
  });

  it('模型成功返回后记账，记账失败也不打断分镜', async () => {
    const created: unknown[] = [];
    const prisma = {
      costLedger: {
        create: jest.fn().mockRejectedValue(new Error('ledger unavailable')),
      },
      videoStoryboard: {
        create: async ({ data }: { data: unknown }) => {
          created.push(data);
          return { id: 'sb1', title: '番茄炒蛋', platform: 'douyin', shots: (data as { shots: unknown }).shots, created_at: new Date() };
        },
      },
    };
    const ai = {
      generateText: jest.fn().mockResolvedValue({
        content: JSON.stringify({
          shots: [
            { visual: '切番茄', voiceover: '先把番茄切块。', subtitle: '先把番茄切块。', durationSeconds: 6 },
            { visual: '打鸡蛋', voiceover: '鸡蛋打散。', subtitle: '鸡蛋打散。', durationSeconds: 6 },
            { visual: '下锅', voiceover: '热锅凉油，先炒鸡蛋再下番茄。', subtitle: '热锅凉油，先炒鸡蛋再下番茄。', durationSeconds: 6 },
          ],
        }),
        provider: 'deepseek',
        model: 'deepseek-flash',
        cost_amount: 0.004,
        usage: { prompt_tokens: 80, completion_tokens: 40, total_tokens: 120 },
      }),
    };
    const service = new StoryboardService(prisma as never, { generate: async () => ({ id: 'job1' }) } as never, ai as never);
    const board = await service.create('t1', 'u1', { topic: '番茄炒蛋', body: '先把番茄切块，鸡蛋打散。热锅凉油。', platform: 'douyin' });
    expect(board.shots.length).toBeGreaterThan(0);
    expect(ai.generateText).toHaveBeenCalled();
    expect(prisma.costLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tenant_id: 't1', source: 'storyboard', model_name: 'deepseek-flash', tokens_used: 120 }),
    });
    expect(created).toHaveLength(1);
  });
});
