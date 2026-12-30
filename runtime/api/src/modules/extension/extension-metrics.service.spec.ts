import { ExtensionMetricsService } from './extension-metrics.service';

describe('浏览器助手把本页指标写入数据分析', () => {
  it('确认后的可见数字会交给已发布任务回填', async () => {
    const recorded: any[] = [];
    const prisma = {
      publishTask: {
        findMany: async () => ([{
          id: 'task-1',
          platform_post_url: 'https://www.xiaohongshu.com/explore/abc',
          completed_at: new Date(),
          content: { title: '午饭别将就' },
          platform_content: { platform: 'xhs' },
          platform_account: { platform: 'xhs' },
        }]),
      },
    };
    const analytics = {
      recordUserEngagement: async (_tenant: string, taskId: string, input: Record<string, unknown>) => {
        recorded.push({ taskId, input });
        return { id: 'stats-1' };
      },
    };
    const service = new ExtensionMetricsService(prisma as never, analytics as never);
    const listed = await service.listReturnTasks('t1');
    expect(listed.tasks[0].id).toBe('task-1');
    const result = await service.recordFromExtension('t1', {
      taskId: 'task-1',
      platform: 'xhs',
      views: 88,
      likes: 6,
    }, 'u1');
    expect(result.ok).toBe(true);
    expect(recorded[0].taskId).toBe('task-1');
    expect(recorded[0].input.views).toBe(88);
  });
});
