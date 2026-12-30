import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { normalizeMetricsReturn } from './metrics-return';

@Injectable()
export class ExtensionMetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  async listReturnTasks(tenantId: string) {
    const tasks = await this.prisma.publishTask.findMany({
      where: { tenant_id: tenantId, status: { in: ['manual_done', 'published'] } },
      orderBy: { completed_at: 'desc' },
      take: 50,
      select: {
        id: true,
        platform_post_url: true,
        completed_at: true,
        content: { select: { title: true } },
        platform_content: { select: { platform: true } },
        platform_account: { select: { platform: true } },
      },
    });
    return {
      tasks: tasks.map((task) => ({
        id: task.id,
        title: task.content?.title || '未命名内容',
        platform: task.platform_content?.platform || task.platform_account?.platform || '',
        postUrl: task.platform_post_url || '',
        completedAt: task.completed_at,
      })),
    };
  }

  async recordFromExtension(tenantId: string, raw: unknown, userId?: string) {
    let payload;
    try {
      payload = normalizeMetricsReturn(raw);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '回传内容不正确');
    }
    const row = await this.analytics.recordUserEngagement(tenantId, payload.taskId, {
      views: payload.views,
      likes: payload.likes,
      comments: payload.comments,
      saves: payload.saves,
      shares: payload.shares,
      followers: payload.followers,
    }, userId);
    return {
      ok: true,
      taskId: payload.taskId,
      notice: '已把本页可见指标写入数据分析。数字来自你确认过的采集结果，不是平台接口拉取。',
      statsId: row.id,
    };
  }
}
