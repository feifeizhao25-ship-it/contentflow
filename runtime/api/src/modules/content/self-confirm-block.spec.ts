import { ContentService } from './content.service';

describe('拦截级草稿不能自行确认', () => {
  const previous = process.env.MARKET_REGION;
  afterEach(() => {
    if (previous === undefined) delete process.env.MARKET_REGION;
    else process.env.MARKET_REGION = previous;
  });

  function build(body: string) {
    const prisma = {
      user: { count: async () => 0 },
      content: {
        findFirst: async () => ({ id: 'c1', status: 'pending_review', title: '面膜', body, created_by: 'owner-1' }),
        update: jest.fn(),
      },
      reviewLog: { create: jest.fn() },
    };
    return { prisma, service: new ContentService(prisma as never) };
  }

  it('含拦截用语时拒绝，不改成已通过', async () => {
    delete process.env.MARKET_REGION;
    const { prisma, service } = build('七天美白，快来买。');
    await expect(service.selfConfirm('c1', 'tenant-a', { sub: 'owner-1', role: 'owner' }, { confirm: true })).rejects.toThrow(/拦截/);
    expect(prisma.content.update).not.toHaveBeenCalled();
  });

  it('没有拦截项时仍可自行确认', async () => {
    delete process.env.MARKET_REGION;
    const { prisma, service } = build('今天的护肤笔记，只写使用感受。');
    await expect(service.selfConfirm('c1', 'tenant-a', { sub: 'owner-1', role: 'owner' }, { confirm: true })).resolves.toEqual({ success: true, selfConfirmed: true });
    expect(prisma.content.update).toHaveBeenCalled();
  });
});
