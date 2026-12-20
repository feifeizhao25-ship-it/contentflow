import { AnalyticsService } from './analytics.service';

describe('回流指标按任务覆盖写入', () => {
  it('同一任务再次提交会更新而不是新增累加', async () => {
    const rows: any[] = [];
    const prisma = {
      publishTask: {
        findFirst: async () => ({ id: 'task-1', tenant_id: 't1', status: 'published' }),
      },
      contentStats: {
        findFirst: async () => rows[0] ?? null,
        create: async ({ data }: any) => {
          const row = { id: 's1', ...data };
          rows.push(row);
          return row;
        },
        update: async ({ data }: any) => {
          rows[0] = { ...rows[0], ...data };
          return rows[0];
        },
        findMany: async () => rows.map((row) => ({
          ...row,
          publish_task_id: 'task-1',
          publish_task: {
            content: { id: 'c1', title: '冬季养生' },
            platform_content: { platform: 'douyin' },
            completed_at: new Date(),
          },
        })),
      },
      activityLog: { create: async () => ({}) },
    };
    const service = new AnalyticsService(prisma as never);
    await service.recordUserEngagement('t1', 'task-1', { views: 10, likes: 1 });
    await service.recordUserEngagement('t1', 'task-1', { views: 30, likes: 4 });
    expect(rows).toHaveLength(1);
    expect(rows[0].views).toBe(30);
    const board = await service.roiBoard('t1');
    expect(board.platforms[0].platformName).toBe('抖音');
    expect(board.platforms[0].views).toBe(30);
  });
});
