import { AnalyticsService } from './analytics.service';

describe('回流数据空态', () => {
  it('没有回填记录时不编造看板数字', async () => {
    const prisma = {
      contentStats: { findMany: async () => [] },
    };
    const service = new AnalyticsService(prisma as never);
    const board = await service.roiBoard('t1');
    expect(board.available).toBe(false);
    expect(board.platforms).toEqual([]);
    const topics = await service.nextTopics('t1');
    expect(topics.available).toBe(false);
    expect(topics.topics).toEqual([]);
  });
});
