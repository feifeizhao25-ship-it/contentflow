import { HomeService } from './home.service';

function service(counts: { content?: number; checks?: number; tasks?: number; notes?: number; goals?: number }) {
  const prisma = {
    persona: { findFirst: async () => ({ audience: '到店客人', config: { platforms: '小红书' } }) },
    content: { count: async () => counts.content ?? 0 },
    activityLog: { count: async () => counts.checks ?? 0 },
    reviewLog: { count: async () => 0 },
    publishTask: { count: async () => counts.tasks ?? 0 },
    contentStats: { count: async () => counts.notes ?? 0 },
    growthGoal: { count: async () => counts.goals ?? 0 },
  };
  return new HomeService(prisma as never);
}

describe('首周步骤：记下发布', () => {
  it('只设置了增长目标时，记下发布不算完成', async () => {
    const { done } = await service({ content: 1, checks: 1, tasks: 1, notes: 0, goals: 3 }).weekSteps('tenant-a');
    expect(done).toEqual(['回答三个问题', '生成首篇', '完成合规检查', '打开发布材料']);
    expect(done).not.toContain('记下发布');
  });

  it('有用户填写的发布记录时才算记下发布', async () => {
    const { done } = await service({ notes: 1, goals: 0 }).weekSteps('tenant-a');
    expect(done).toContain('记下发布');
  });
});

describe('团队最近操作', () => {
  it('自动合规检查不进入最近五条', async () => {
    const now = new Date();
    const prisma = {
      tenant: { findUnique: async () => ({ plan: 'team' }) },
      user: { findMany: async () => [{ id: 'u', name: '甲', role: 'owner' }] },
      activityLog: {
        findMany: async () => [
          { id: 'log-check', action: 'compliance.check', user_id: 'u', created_at: now },
          { id: 'log-real', action: 'content.saved', user_id: 'u', created_at: new Date(now.getTime() - 1000) },
        ],
      },
      content: { findMany: async () => [{ id: 'c1', title: '新品试喝', created_by: 'u', created_at: now }] },
      reviewLog: { findMany: async () => [] },
      publishTask: { findMany: async () => [] },
    };
    const view = await (new HomeService(prisma as never) as unknown as { teamView: (id: string, n: number, rows: unknown[]) => Promise<{ activity: Array<{ text: string }> }> }).teamView('tenant-a', 0, []);
    expect(view.activity.map((row) => row.text).join('\n')).not.toContain('合规检查');
    expect(view.activity.some((row) => row.text.includes('新品试喝'))).toBe(true);
  });
});
