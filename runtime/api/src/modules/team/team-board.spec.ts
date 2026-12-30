import { buildTeamBoard, normalizeTeamBoardDays } from './team-board';
import { TeamService } from './team.service';

describe('团队产出看板', () => {
  const now = new Date('2026-12-30T00:00:00.000Z');

  it('只接受 7 / 30 / 90 天，缺省为 30 天', () => {
    expect(normalizeTeamBoardDays(7)).toBe(7);
    expect(normalizeTeamBoardDays('90')).toBe(90);
    expect(normalizeTeamBoardDays('12')).toBe(30);
  });

  it('没有数据时返回真实零值和空状态，不编造业绩', () => {
    const board = buildTeamBoard({
      days: 7,
      now,
      members: [{ id: 'u1', name: '林编辑', email: 'lin@example.com', role: 'editor' }],
      contents: [],
      tasks: [],
      exports: [],
      interactions: [],
    });
    expect(board.available).toBe(false);
    expect(board.totals).toEqual(board.empty);
    expect(board.notice).toMatch(/不会|还没有/);
    expect(board.members[0].drafts).toBe(0);
  });

  it('只汇总时间窗口内的真实草稿、发布、指标和高意向转化', () => {
    const board = buildTeamBoard({
      days: 7,
      now,
      members: [{ id: 'u1', name: '林编辑', email: 'lin@example.com', role: 'editor' }],
      contents: [
        { id: 'c1', status: 'draft', created_by: 'u1', created_at: '2026-12-28T00:00:00.000Z' },
        { id: 'c2', status: 'rejected', created_by: 'u1', created_at: '2026-12-27T00:00:00.000Z' },
        { id: 'c3', status: 'pending_review', created_by: 'u1', created_at: '2026-12-26T00:00:00.000Z' },
        { id: 'old', status: 'draft', created_by: 'u1', created_at: '2026-11-01T00:00:00.000Z' },
      ],
      tasks: [
        { content_id: 'c1', status: 'manual_done', created_by: 'u1', platform: 'douyin', created_at: '2026-12-28T00:00:00.000Z' },
      ],
      exports: [
        { platform: 'douyin', views: 800, likes: 20, comments: 3, saves: 5, published_at: '2026-12-28T00:00:00.000Z' },
      ],
      interactions: [
        { intent: 'high_intent', status: 'replied', occurred_at: '2026-12-29T00:00:00.000Z' },
        { intent: 'high_intent', status: 'unread', occurred_at: '2026-12-29T00:00:00.000Z' },
      ],
    });
    expect(board.available).toBe(true);
    expect(board.totals.drafts).toBe(1);
    expect(board.totals.published).toBe(1);
    expect(board.totals.views).toBe(800);
    expect(board.totals.likes).toBe(20);
    expect(board.totals.comments).toBe(3);
    expect(board.totals.saves).toBe(5);
    expect(board.totals.highIntentConverted).toBe(1);
    expect(board.totals.complianceBlocked).toBe(1);
    expect(board.totals.pendingReview).toBe(1);
    expect(board.platforms[0]).toMatchObject({ platformName: '抖音', posts: 1 });
  });

  it('服务按工作区读取真实记录', async () => {
    const prisma = {
      user: { findMany: async () => [{ id: 'u1', email: 'lin@example.com', name: '林编辑', role: 'editor' }] },
      content: { findMany: async () => [] },
      publishTask: { findMany: async () => [] },
      platformExportRecord: { findMany: async () => [] },
      interactionMessage: { findMany: async () => [] },
    };
    const service = new TeamService(prisma as never);
    const board = await service.outputBoard('t1', 30);
    expect(board.available).toBe(false);
    expect(board.totals.published).toBe(0);
    expect(board.members).toHaveLength(1);
  });
});
