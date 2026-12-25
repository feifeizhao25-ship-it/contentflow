import { buildTeamOpsDashboard, teamOpsCsv } from './team-ops';
import { TeamService } from './team.service';

describe('团队运营看板汇总', () => {
  it('没有内容和导入数据时返回中文空态，不编造数字', () => {
    const board = buildTeamOpsDashboard({
      members: [{ id: 'u1', name: '林编辑', email: 'lin@example.com', role: 'editor' }],
      contents: [],
      tasks: [],
      reviews: [],
      exports: [],
    });
    expect(board.available).toBe(false);
    expect(board.notice).toMatch(/上传平台导出/);
    expect(board.members[0].views).toBe(0);
    expect(board.approvals.turnaroundNotice).toBe('暂无审批记录');
  });

  it('按成员汇总真实产出、一次通过和匹配到的导入阅读', () => {
    const board = buildTeamOpsDashboard({
      members: [
        { id: 'u1', name: '林编辑', email: 'lin@example.com', role: 'editor' },
        { id: 'u2', name: '周运营', email: 'zhou@example.com', role: 'admin' },
      ],
      contents: [
        { id: 'c1', title: '冬季热饮怎么选', status: 'approved', created_by: 'u1' },
        { id: 'c2', title: '通勤穿搭', status: 'pending_review', created_by: 'u2' },
      ],
      tasks: [
        { content_id: 'c1', status: 'manual_done', created_by: 'u1', platform: 'douyin' },
      ],
      reviews: [
        { content_id: 'c1', action: 'submit', created_at: '2026-12-01T02:00:00.000Z' },
        { content_id: 'c1', action: 'approve', created_at: '2026-12-01T04:00:00.000Z' },
      ],
      exports: [
        { title: '冬季热饮怎么选', platform: 'douyin', views: 1200, likes: 30, comments: 4, saves: 8, shares: 2 },
      ],
    });
    expect(board.available).toBe(true);
    const lin = board.members.find((row) => row.userId === 'u1')!;
    expect(lin.createdContents).toBe(1);
    expect(lin.publishedCount).toBe(1);
    expect(lin.firstPassCount).toBe(1);
    expect(lin.views).toBe(1200);
    expect(lin.interactions).toBe(44);
    expect(board.approvals.pending).toBe(1);
    expect(board.approvals.averageTurnaroundHours).toBe(2);
    expect(board.platformMatrix[0]).toMatchObject({ name: '林编辑', platformName: '抖音', posts: 1 });
    expect(teamOpsCsv(board)).toContain('林编辑');
  });

  it('服务按工作区读取成员和导入记录', async () => {
    const prisma = {
      user: { findMany: async () => [{ id: 'u1', email: 'lin@example.com', name: '林编辑', role: 'editor' }] },
      content: { findMany: async () => [] },
      publishTask: { findMany: async () => [] },
      reviewLog: { findMany: async () => [] },
      platformExportRecord: { findMany: async () => [] },
    };
    const service = new TeamService(prisma as never);
    const board = await service.opsDashboard('t1');
    expect(board.available).toBe(false);
    expect(board.members).toHaveLength(1);
  });
});
