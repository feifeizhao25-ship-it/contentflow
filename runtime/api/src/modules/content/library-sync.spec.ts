import { ContentService, contentLibraryLabel } from './content.service';
import { HomeService } from '../home/home.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { publishTaskInWindow } from '../analytics/own-data-overview';
import { MaterialsService } from '../materials/materials.service';

describe('保存、排期、手动发布后的内容库和统计', () => {
  const saved = {
    id: 'c1',
    tenant_id: 't',
    status: 'published',
    title: '室温',
    body: '正文',
    source: 'ai',
    created_at: new Date(),
    ai_params: {
      images: [{ platform: 'xhs', platformName: '小红书', aspectRatio: '3:4', url: 'data:image/svg+xml,abc', aiGeneratedLabel: '本配图由 AI 生成' }],
    },
  };

  it('内容列表跨状态返回，并标出已手动发布', async () => {
    expect(contentLibraryLabel('draft')).toBe('草稿');
    expect(contentLibraryLabel('approved', ['manual_pending'])).toBe('已排期');
    expect(contentLibraryLabel('approved', ['manual_done'])).toBe('已手动发布');
    expect(contentLibraryLabel('published')).toBe('已手动发布');
    const prisma: any = {
      content: {
        findMany: jest.fn(async () => [saved]),
        count: jest.fn(async () => 1),
      },
      publishTask: { findMany: jest.fn(async () => [{ content_id: 'c1', status: 'manual_done' }]) },
      material: { findMany: jest.fn(async () => []) },
    };
    const page = await new ContentService(prisma).findAll('t', {});
    expect(page.contents).toHaveLength(1);
    expect(page.contents[0].status_label).toBe('已手动发布');
    expect(page.contents[0].cover_image_url).toContain('svg');
    const materials = await new MaterialsService(prisma).getList('t');
    expect(materials[0]).toMatchObject({ material_type: 'image', name: '小红书配图', file_url: 'data:image/svg+xml,abc' });
  });

  it('今日把已保存内容和已手动发布算进去，未排期的人工任务也算待发', async () => {
    const prisma: any = {
      platformAccount: { findMany: async () => [] },
      content: {
        count: jest.fn(async ({ where }: { where: { status?: { not?: string } | string } }) => {
          if (where.status && typeof where.status === 'object' && where.status.not === 'deleted') return 1;
          return 0;
        }),
      },
      publishTask: {
        count: jest.fn(async ({ where }: { where: { status?: { in?: string[] } | string; OR?: unknown[] } }) => {
          const statuses = Array.isArray(where.status) ? where.status : where.status && typeof where.status === 'object' ? where.status.in ?? [] : [where.status];
          if (statuses.includes('manual_done')) {
            expect(where.OR).toEqual(expect.arrayContaining([expect.objectContaining({ completed_at: expect.anything() })]));
            return 1;
          }
          if (statuses.includes('manual_pending')) return 1;
          return 0;
        }),
      },
      material: { count: async () => 0 },
      aIGeneration: { count: async () => 1 },
    };
    const signals = await new HomeService(prisma).signals('t', 'u', new Date());
    expect(signals.content_7d).toBe(1);
    expect(signals.published_7d).toBe(1);
    expect(signals.scheduled_upcoming).toBe(1);
    expect(signals.generated_unsaved).toBe(0);
  });

  it('复盘按创建、完成或计划时间计入发布任务，已发布内容按更新时间也计入', async () => {
    const range = { start: new Date('2026-12-14T16:00:00.000Z'), end: new Date('2026-12-21T16:00:00.000Z') };
    expect(publishTaskInWindow(range).OR.map((item) => Object.keys(item)[0])).toEqual(['created_at', 'completed_at', 'scheduled_at']);
    const prisma: any = {
      publishTask: {
        groupBy: jest.fn(async ({ where: query }: { where: { OR?: Array<Record<string, unknown>> } }) => {
          expect((query.OR ?? []).map((item) => Object.keys(item)[0])).toEqual(['created_at', 'completed_at', 'scheduled_at']);
          return [{ status: 'manual_done', _count: { _all: 1 } }, { status: 'manual_pending', _count: { _all: 1 } }];
        }),
        findMany: jest.fn(async () => []),
      },
      aIGeneration: { groupBy: jest.fn(async () => [{ generation_type: 'content_pack', _count: { _all: 1 } }]) },
      content: {
        count: jest.fn()
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(1)
          .mockResolvedValue(0),
      },
      contentStats: { findMany: jest.fn(async () => []) },
    };
    const overview = await new AnalyticsService(prisma).getOverview('t', new Date('2026-12-18T02:00:00.000Z'));
    expect(overview.week.publish.total).toBe(2);
    expect(overview.week.publish.manualDone).toBe(1);
    expect(overview.week.publish.manualPending).toBe(1);
    expect(overview.week.ai.savedAsContent).toBe(1);
    expect(overview.week.ai.approvedOrPublished).toBe(1);
  });
});
