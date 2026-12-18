import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  AI_TYPE_TEXT,
  AI_TYPE_TEXT_EN,
  OverviewLang,
  engagementUnavailable,
  PublishSummary,
  failureReasonText,
  lastCompleteChinaWeek,
  overviewWindows,
  publishTaskInWindow,
  summarizePublish,
} from './own-data-overview';
import { weeklySheets } from './weekly-report';
import { buildPdf } from './pdf';
import { buildDocx } from './docx';
import { buildXlsx } from './xlsx';
import { engagementTakeaway, type EngagementSample } from './engagement-takeaways';
import { BadRequestException, NotFoundException } from '@nestjs/common';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(tenantId: string, dateRange: { start: Date; end: Date }) {
    // 汇总数据
    const publishWhere = {
      tenant_id: tenantId,
      created_at: { gte: dateRange.start, lte: dateRange.end },
    };
    const [publishByStatus, contentStats, accountStats] = await Promise.all([
      this.prisma.publishTask.groupBy({
        by: ['status'],
        where: publishWhere,
        _count: { _all: true },
      }),
      this.prisma.content.findMany({
        where: {
          tenant_id: tenantId,
          created_at: { gte: dateRange.start, lte: dateRange.end },
        },
        select: { status: true, content_type: true },
      }),
      this.prisma.platformAccount.findMany({
        where: { tenant_id: tenantId, status: 'active' },
        select: { platform: true, follower_count: true },
      }),
    ]);

    // 成功 / 失败按任务的真实状态统计（原来这两个数字写死为 0，图表永远显示「没有成功也没有失败」）
    const countOf = (...statuses: string[]) =>
      publishByStatus.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row._count._all, 0);
    return {
      publish: {
        total: publishByStatus.reduce((sum, row) => sum + row._count._all, 0),
        success: countOf('published'),
        failed: countOf('failed'),
      },
      content: {
        total: contentStats.length,
        byStatus: contentStats.reduce((acc, c) => {
          acc[c.status] = (acc[c.status] || 0) + 1;
          return acc;
        }, {} as Record<string, number>),
      },
      accounts: {
        total: accountStats.length,
        totalFollowers: accountStats.reduce((sum, a) => sum + (a.follower_count || 0), 0),
      },
    };
  }

  /**
   * 「数据分析」页：本周 / 本月（北京时间）的发布任务、失败原因、AI 生成与采纳情况。
   * 只读自有数据；平台互动数据在接通授权前不提供（engagement.available=false）。
   */
  async getOverview(tenantId: string, now: Date | number = Date.now(), lang: OverviewLang = 'zh') {
    const windows = overviewWindows(now, process.env.MARKET_REGION === 'global' ? 'global' : 'cn');
    const taskWindow = (range: { start: Date; end: Date }) => ({
      tenant_id: tenantId,
      ...publishTaskInWindow(range),
    });
    const publishFor = async (range: { start: Date; end: Date }): Promise<PublishSummary> => {
      const rows = await this.prisma.publishTask.groupBy({
        by: ['status'],
        where: taskWindow(range),
        _count: { _all: true },
      });
      return summarizePublish(rows.map((r: any) => ({ status: r.status, n: r._count._all })));
    };
    const aiFor = async (range: { start: Date; end: Date }) => {
      const rows = await this.prisma.aIGeneration.groupBy({
        by: ['generation_type'],
        where: { tenant_id: tenantId, status: 'success', created_at: { gte: range.start, lt: range.end } },
        _count: { _all: true },
      });
      const byType = rows
        .map((r: any) => ({ type: r.generation_type, label: (lang === 'en' ? AI_TYPE_TEXT_EN : AI_TYPE_TEXT)[r.generation_type] ?? (lang === 'en' ? 'Other' : '其他'), count: r._count._all }))
        .sort((a: any, b: any) => b.count - a.count);
      const contentWhere = { tenant_id: tenantId, source: 'ai', created_at: { gte: range.start, lt: range.end } };
      const [savedAsContent, approvedOrPublished] = await Promise.all([
        this.prisma.content.count({ where: contentWhere }),
        this.prisma.content.count({
          where: {
            tenant_id: tenantId,
            source: 'ai',
            status: { in: ['approved', 'published'] },
            OR: [
              { created_at: { gte: range.start, lt: range.end } },
              { updated_at: { gte: range.start, lt: range.end } },
            ],
          },
        }),
      ]);
      return {
        generations: byType.reduce((s: number, r: any) => s + r.count, 0),
        byType,
        // 采纳：AI 生成后保存进内容库的篇数，以及其中已通过审核 / 已发布的篇数
        savedAsContent,
        approvedOrPublished,
      };
    };

    const failedRows = await this.prisma.publishTask.findMany({
      where: { ...taskWindow(windows.month), status: 'failed' },
      select: { error_code: true, error_message: true },
      take: 500,
    });
    const reasons = new Map<string, number>();
    for (const row of failedRows) {
      const text = failureReasonText(row.error_code, row.error_message, lang);
      reasons.set(text, (reasons.get(text) ?? 0) + 1);
    }

    const [weekPublish, monthPublish, weekAi, monthAi] = await Promise.all([
      publishFor(windows.week),
      publishFor(windows.month),
      aiFor(windows.week),
      aiFor(windows.month),
    ]);

    return {
      timezone: windows.timezone,
      generatedAt: new Date(now).toISOString(),
      week: { start: windows.week.start.toISOString(), publish: weekPublish, ai: weekAi },
      month: { start: windows.month.start.toISOString(), publish: monthPublish, ai: monthAi },
      failureReasons: [...reasons.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      engagement: engagementUnavailable(lang),
      userEngagement: await this.userEngagement(tenantId, undefined, lang === 'en' ? 'en' : 'zh'),
    };
  }

  private async userEngagement(tenantId: string, range?: { start: Date; end: Date }, lang: 'zh' | 'en' = 'zh') {
    const findMany = this.prisma.contentStats?.findMany;
    if (!findMany) return { rows: [] as EngagementSample[], takeaway: engagementTakeaway([], lang) };
    try {
      const rows = await findMany({
        where: {
          source: { in: ['user', 'wechat_mp'] },
          publish_task: { tenant_id: tenantId },
          ...(range ? { recorded_at: { gte: range.start, lt: range.end } } : {}),
        },
        select: {
          views: true, likes: true, comments: true, saves: true, shares: true, followers_gained: true, source: true, recorded_at: true,
          publish_task: { select: { platform_content: { select: { platform: true } } } },
        },
        orderBy: { recorded_at: 'desc' },
        take: 200,
      });
      const samples: EngagementSample[] = rows.map((row: any) => ({
        platform: row.publish_task?.platform_content?.platform || '未标明平台',
        views: row.views, likes: row.likes, comments: row.comments, saves: row.saves, shares: row.shares, followers: row.followers_gained,
        source: row.source === 'wechat_mp' ? 'wechat_mp' : 'user',
        recordedAt: row.recorded_at ? new Date(row.recorded_at).toISOString() : null,
      }));
      return { rows: samples, takeaway: engagementTakeaway(samples, lang) };
    } catch {
      return { rows: [] as EngagementSample[], takeaway: engagementTakeaway([], lang) };
    }
  }

  async recordUserEngagement(tenantId: string, taskId: string, input: Record<string, unknown>, userId?: string) {
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId, status: { in: ['manual_done', 'published'] } },
    });
    if (!task) throw new NotFoundException('没有可回填的已发布任务');
    const field = (key: string) => {
      if (input[key] == null || input[key] === '') return 0;
      const n = Number(input[key]);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) throw new BadRequestException('请填写非负整数');
      return n;
    };
    const row = await this.prisma.contentStats.create({
      data: {
        publish_task_id: taskId,
        views: field('views'),
        likes: field('likes'),
        comments: field('comments'),
        saves: field('saves'),
        shares: field('shares'),
        followers_gained: field('followers'),
        source: 'user',
        recorded_at: new Date(),
      },
    });
    try {
      await (this.prisma as any).activityLog.create({
        data: { tenant_id: tenantId, user_id: userId || null, action: 'engagement.recorded', resource_type: 'publish_task', resource_id: taskId, details: {} },
      });
    } catch { /* 记下动态失败不影响已保存的互动 */ }
    return row;
  }

  /**
   * 本周报告。只查当前工作区已保存的内容、发布任务和 AI 记录。
   * xlsx 与 PDF 用同一份字段。互动数据没有平台授权时只写说明，不填播放、点赞或涨粉。
   * 套餐里的「导出格式」仍是未执行的权益，所以这里只按登录和工作区隔离，不另加套餐门槛。
   */
  /** 周报导出用的发布和生成计数。必须和明细用同一个窗口，不能再读「本周」概览。 */
  private async weeklyCounts(tenantId: string, range: { start: Date; end: Date }, lang: OverviewLang) {
    const taskWindow = {
      tenant_id: tenantId,
      OR: [
        { scheduled_at: { gte: range.start, lt: range.end } },
        { scheduled_at: null, created_at: { gte: range.start, lt: range.end } },
      ],
    };
    const rows = await this.prisma.publishTask.groupBy({
      by: ['status'],
      where: taskWindow,
      _count: { _all: true },
    });
    const publish = summarizePublish(rows.map((row: { status: string; _count: { _all: number } }) => ({ status: row.status, n: row._count._all })));
    const generated = await this.prisma.aIGeneration.groupBy({
      by: ['generation_type'],
      where: { tenant_id: tenantId, status: 'success', created_at: { gte: range.start, lt: range.end } },
      _count: { _all: true },
    });
    const byType = generated
      .map((row: { generation_type: string; _count: { _all: number } }) => ({
        type: row.generation_type,
        label: (lang === 'en' ? AI_TYPE_TEXT_EN : AI_TYPE_TEXT)[row.generation_type] ?? (lang === 'en' ? 'Other' : '其他'),
        count: row._count._all,
      }))
      .sort((a, b) => b.count - a.count);
    const contentWhere = { tenant_id: tenantId, source: 'ai', created_at: { gte: range.start, lt: range.end } };
    const [savedAsContent, approvedOrPublished] = await Promise.all([
      this.prisma.content.count({ where: contentWhere }),
      this.prisma.content.count({ where: { ...contentWhere, status: { in: ['approved', 'published'] } } }),
    ]);
    return {
      publish,
      ai: {
        generations: byType.reduce((sum, row) => sum + row.count, 0),
        byType,
        savedAsContent,
        approvedOrPublished,
      },
    };
  }

  private async weeklySheetsFor(tenantId: string, now: Date | number, lang: OverviewLang) {
    const region = process.env.MARKET_REGION === 'global' ? 'global' : 'cn';
    const windows = overviewWindows(now, region);
    if (region === 'cn') windows.week = lastCompleteChinaWeek(now);
    const counted = await this.weeklyCounts(tenantId, windows.week, lang);
    const overview = await this.getOverview(tenantId, now, lang);
    const taskWindow = {
      tenant_id: tenantId,
      OR: [
        { scheduled_at: { gte: windows.week.start, lt: windows.week.end } },
        { scheduled_at: null, created_at: { gte: windows.week.start, lt: windows.week.end } },
      ],
    };
    const [contents, tasks] = await Promise.all([
      this.prisma.content.findMany({
        where: {
          tenant_id: tenantId,
          status: { not: 'deleted' },
          created_at: { gte: windows.week.start, lt: windows.week.end },
        },
        select: { title: true, content_type: true, status: true, created_at: true },
        orderBy: { created_at: 'desc' },
        take: 501,
      }),
      this.prisma.publishTask.findMany({
        where: taskWindow,
        select: {
          status: true,
          scheduled_at: true,
          created_at: true,
          platform_content: { select: { platform: true } },
          platform_account: { select: { platform: true } },
        },
        orderBy: { created_at: 'desc' },
        take: 501,
      }),
    ]);
    const truncated = contents.length > 500 || tasks.length > 500;
    const sheets = weeklySheets({
      lang,
      windowStart: windows.week.start,
      windowEnd: windows.week.end,
      publish: counted.publish,
      ai: counted.ai,
      contents: contents.slice(0, 500),
      tasks: tasks.slice(0, 500).map((row) => ({
        platform: row.platform_content?.platform ?? row.platform_account?.platform ?? null,
        status: row.status,
        scheduled_at: row.scheduled_at,
        created_at: row.created_at,
      })),
      engagementNote: overview.engagement.detail,
      userEngagement: (await this.userEngagement(tenantId, windows.week, lang === 'en' ? 'en' : 'zh')).rows,
      truncated,
    });
    return { sheets, truncated };
  }

  async weeklyWorkbook(tenantId: string, now: Date | number = Date.now(), lang: OverviewLang = 'zh') {
    const report = await this.weeklySheetsFor(tenantId, now, lang);
    return { filename: 'weekly-report.xlsx', body: buildXlsx(report.sheets), truncated: report.truncated };
  }

  async weeklyDocx(tenantId: string, now: Date | number = Date.now(), lang: OverviewLang = 'zh') {
    const report = await this.weeklySheetsFor(tenantId, now, lang);
    return { filename: 'weekly-report.docx', body: buildDocx(report.sheets), truncated: report.truncated };
  }

  async weeklyPdf(tenantId: string, now: Date | number = Date.now(), lang: OverviewLang = 'zh') {
    const report = await this.weeklySheetsFor(tenantId, now, lang);
    return { filename: 'weekly-report.pdf', body: await buildPdf(report.sheets), truncated: report.truncated };
  }
}
