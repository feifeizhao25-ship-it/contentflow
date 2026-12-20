import { ComplianceCenterService } from './compliance-center.service';

function archiveService(platformsByContent: Array<{ id: string; title: string; platforms: string[] }>) {
  const prisma = {
    content: {
      findMany: async () => platformsByContent.map((item) => ({
        id: item.id,
        title: item.title,
        body: '正文',
        status: 'published',
        created_at: new Date('2026-12-10T02:00:00.000Z'),
        reviewed_at: null,
        reviewed_by: null,
        platform_contents: item.platforms.map((platform) => ({ platform })),
        publish_tasks: [],
      })),
    },
  };
  return new ComplianceCenterService(prisma as never);
}

describe('合规档案按平台别名筛选', () => {
  const rows = [
    { id: 'c-xhs', title: '小红书笔记', platforms: ['xhs'] },
    { id: 'c-mp', title: '公众号长文', platforms: ['wechat_mp'] },
    { id: 'c-alias', title: '别名记录', platforms: ['xiaohongshu', 'wechat'] },
    { id: 'c-zh', title: '中文平台名', platforms: ['小红书', '微信公众号'] },
    { id: 'c-dy', title: '抖音口播', platforms: ['douyin'] },
  ];

  it('按小红书或 xiaohongshu 能筛到 xhs 记录', async () => {
    const service = archiveService(rows);
    const byCode = await service.archives('t1', { platform: 'xiaohongshu' });
    const byName = await service.archives('t1', { platform: '小红书' });
    expect(byCode.rows.map((row) => row.id).sort()).toEqual(['c-alias', 'c-xhs', 'c-zh']);
    expect(byName.rows.map((row) => row.id).sort()).toEqual(['c-alias', 'c-xhs', 'c-zh']);
    expect(byCode.rows.every((row) => row.platforms.includes('xhs'))).toBe(true);
  });

  it('按微信公众号、wechat、wechat_official 能筛到公众号记录', async () => {
    const service = archiveService(rows);
    for (const platform of ['wechat_mp', 'wechat', 'wechat_official', '微信公众号']) {
      const result = await service.archives('t1', { platform });
      expect(result.rows.map((row) => row.id).sort()).toEqual(['c-alias', 'c-mp', 'c-zh']);
    }
  });

  it('抖音筛选不会带出其他平台', async () => {
    const service = archiveService(rows);
    const result = await service.archives('t1', { platform: '抖音' });
    expect(result.rows.map((row) => row.id)).toEqual(['c-dy']);
  });
});
