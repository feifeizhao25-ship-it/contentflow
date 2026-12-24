import { AnalyticsService } from './analytics.service';
import { engagementCsvTemplate, ENGAGEMENT_CSV_HEADER } from './csv-template';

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

  it('标准表格模板含中文表头和一行示例，示例需删除后再导入', () => {
    const csv = engagementCsvTemplate();
    expect(csv.startsWith(ENGAGEMENT_CSV_HEADER)).toBe(true);
    expect(csv.trim().split('\n')).toHaveLength(2);
    expect(csv).toContain('示例任务编号');
  });

  it('数据回流向导给出三条中文路径，公众号未配置时标明待配置', () => {
    const previousId = process.env.WECHAT_MP_APP_ID;
    const previousSecret = process.env.WECHAT_MP_APP_SECRET;
    delete process.env.WECHAT_MP_APP_ID;
    delete process.env.WECHAT_MP_APP_SECRET;
    const service = new AnalyticsService({} as never);
    const guide = service.returnGuide();
    expect(guide.paths.map((item) => item.id)).toEqual(['csv', 'extension', 'wechat']);
    expect(guide.paths.every((item) => /[\u3400-\u9fff]/.test(item.title + item.detail + item.action + item.status))).toBe(true);
    expect(guide.paths.find((item) => item.id === 'wechat')?.status).toBe('待配置');
    expect(guide.emptyNotice).toMatch(/不会编造/);
    if (previousId === undefined) delete process.env.WECHAT_MP_APP_ID;
    else process.env.WECHAT_MP_APP_ID = previousId;
    if (previousSecret === undefined) delete process.env.WECHAT_MP_APP_SECRET;
    else process.env.WECHAT_MP_APP_SECRET = previousSecret;
  });
});
