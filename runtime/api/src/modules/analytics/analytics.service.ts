import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AIService } from '../ai/ai.service';
import { textRewriteConfigured } from '../ai/compliance-fix';
import { canonicalPlatform } from '../../common/platform-canonical';
import { platformLabelZh } from '../../common/platform-label';
import { recordTextCostSafe } from '../system/record-text-cost';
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
import { wechatStatsConfigured } from '../publish/wechat-mp-stats';
import { engagementCsvTemplateNotice } from './csv-template';
import { readExportTables } from './export-table';
import { dedupeKey, mapSheetRows, pickBestSheet, platformDisplayName } from './export-mapping';
import { buildReviewLoop, type ReviewRecord } from './review-loop';

const EXPORT_MAX_BYTES = 8 * 1024 * 1024;
const EXPORT_EXT = /\.(csv|xlsx|xls)$/i;

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly ai?: AIService,
  ) {}

  async getDashboard(tenantId: string, dateRange: { start: Date; end: Date }) {
    // 汇总数据
    const publishWhere = {
      tenant_id: tenantId,
      created_at: { gte: dateRange.start, lte: dateRange.end },
    };
    const [publishByStatus, contentStats, accountStats, aiGenerationCount] = await Promise.all([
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
      typeof (this.prisma as any).aIGeneration?.count === 'function'
        ? this.prisma.aIGeneration.count({
            where: {
              tenant_id: tenantId,
              status: 'success',
              created_at: { gte: dateRange.start, lte: dateRange.end },
            },
          })
        : Promise.resolve(0),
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
        total: Math.max(contentStats.length, aiGenerationCount),
        savedTotal: contentStats.length,
        aiGenerations: aiGenerationCount,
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
    const completion = input.completionRate == null || input.completionRate === '' ? null : Number(input.completionRate);
    if (completion != null && (!Number.isFinite(completion) || completion < 0 || completion > 100)) {
      throw new BadRequestException('完播率请填写 0 到 100 的数字');
    }
    const payload = {
      views: field('views'),
      likes: field('likes'),
      comments: field('comments'),
      saves: field('saves'),
      shares: field('shares'),
      followers_gained: field('followers'),
      extra_metrics: completion == null ? {} : { completionRate: completion },
      source: 'user',
      recorded_at: new Date(),
    };
    const existing = await this.prisma.contentStats.findFirst({
      where: { publish_task_id: taskId, source: 'user' },
      orderBy: { recorded_at: 'desc' },
    });
    const row = existing
      ? await this.prisma.contentStats.update({ where: { id: existing.id }, data: payload })
      : await this.prisma.contentStats.create({ data: { publish_task_id: taskId, ...payload } });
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

  async importEngagementCsv(tenantId: string, csvRaw: unknown, userId?: string) {
    const csv = String(csvRaw ?? '').replace(/^\uFEFF/, '').trim();
    if (!csv) throw new BadRequestException('请粘贴或上传表格内容');
    const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length < 2) throw new BadRequestException('表格至少需要表头和一行数据');
    const header = lines[0].split(',').map((item) => item.trim());
    const indexOf = (names: string[]) => header.findIndex((item) => names.includes(item));
    const taskIdx = indexOf(['任务编号', 'taskId']);
    if (taskIdx < 0) throw new BadRequestException('表格表头必须包含「任务编号」');
    const col = {
      views: indexOf(['阅读或播放', '阅读', '播放', 'views']),
      likes: indexOf(['点赞', 'likes']),
      comments: indexOf(['评论', 'comments']),
      saves: indexOf(['收藏', 'saves']),
      shares: indexOf(['分享', 'shares']),
      completionRate: indexOf(['完播率', 'completionRate']),
      followers: indexOf(['净增粉丝', 'followers']),
      url: indexOf(['作品链接', '发布链接', 'url']),
    };
    const imported: string[] = [];
    const failed: Array<{ line: number; reason: string }> = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cells = lines[i].split(',').map((item) => item.trim());
      const taskId = cells[taskIdx] ?? '';
      try {
        if (col.url >= 0 && cells[col.url]) {
          await this.prisma.publishTask.updateMany({
            where: { id: taskId, tenant_id: tenantId, status: { in: ['manual_done', 'published', 'manual_pending'] } },
            data: { platform_post_url: cells[col.url] },
          });
        }
        await this.recordUserEngagement(tenantId, taskId, {
          views: col.views >= 0 ? cells[col.views] : 0,
          likes: col.likes >= 0 ? cells[col.likes] : 0,
          comments: col.comments >= 0 ? cells[col.comments] : 0,
          saves: col.saves >= 0 ? cells[col.saves] : 0,
          shares: col.shares >= 0 ? cells[col.shares] : 0,
          followers: col.followers >= 0 ? cells[col.followers] : 0,
          completionRate: col.completionRate >= 0 ? cells[col.completionRate] : '',
        }, userId);
        imported.push(taskId);
      } catch (error) {
        failed.push({ line: i + 1, reason: error instanceof Error ? error.message : '这一行没有导入成功' });
      }
    }
    return { imported: imported.length, failed, notice: imported.length ? `已导入 ${imported.length} 条真实回填数据` : '没有导入任何数据' };
  }

  returnGuide() {
    const wechatReady = wechatStatsConfigured();
    return {
      title: '数据回流向导',
      emptyNotice: '还没有回填的平台数据。下面三条路径都只导入真实指标，不会编造看板数字。',
      paths: [
        {
          id: 'csv',
          title: '下载标准表格并导入',
          status: '可用',
          detail: engagementCsvTemplateNotice(),
          action: '下载表格模板后，按已发布任务编号填写真实阅读、点赞等数字，再导入。',
        },
        {
          id: 'extension',
          title: '浏览器助手采集指引',
          status: '需自行安装',
          detail: '浏览器助手只在你已登录的发布页填入素材，不会代点发布，也不会读取密码。打开创作者数据页后，可由你主动采集本页可见的阅读和互动数字并回传；也可以继续导出或抄录后用表格导入。',
          action: '打开扩展安装说明，安装后在已登录页面使用。最终发布仍由你亲自点击。采集数据前请先打开多端燕数据分析页。',
        },
        {
          id: 'wechat',
          title: '公众号应用编号与密钥配置',
          status: wechatReady ? '已配置' : '待配置',
          detail: wechatReady
            ? '已检测到公众号应用编号和密钥。拉取失败时仍改为人工回填，不会编造阅读数。'
            : '尚未配置公众号应用编号和密钥。配置前请用表格或手工回填真实数据。',
          action: wechatReady ? '可在发布中心尝试拉取公众号阅读与分享。' : '请在公众号开发者设置中配置应用编号和密钥，或继续人工回填。',
        },
      ],
    };
  }

  private async importedExportRows(tenantId: string): Promise<Array<{
    id: string; platform: string; title: string; views: number; likes: number; comments: number; saves: number; shares: number; published_at: Date | null;
  }>> {
    const findMany = (this.prisma as any).platformExportRecord?.findMany;
    if (!findMany) return [];
    try {
      return await findMany({
        where: { tenant_id: tenantId },
        orderBy: { updated_at: 'desc' },
        take: 2000,
      });
    } catch {
      return [];
    }
  }

  async reviewLoop(tenantId: string) {
    const [stats, exports] = await Promise.all([
      this.prisma.contentStats.findMany({
        where: { source: { in: ['user', 'wechat_mp'] }, publish_task: { tenant_id: tenantId } },
        include: { publish_task: { include: { content: { select: { title: true } }, platform_content: { select: { platform: true } } } } },
        take: 500,
      }).catch(() => []),
      this.importedExportRows(tenantId),
    ]);
    const records: ReviewRecord[] = [
      ...exports.map((row: { title: string; platform: string; views: number; likes: number; comments: number; saves: number; shares: number; published_at: Date | null }) => ({
        title: row.title,
        platform: row.platform,
        views: row.views,
        likes: row.likes,
        comments: row.comments,
        saves: row.saves,
        shares: row.shares,
        publishedAt: row.published_at,
      })),
      ...stats.map((row: any) => ({
        title: row.publish_task?.content?.title || '未命名内容',
        platform: row.publish_task?.platform_content?.platform || 'generic',
        views: row.views,
        likes: row.likes,
        comments: row.comments,
        saves: row.saves,
        shares: row.shares,
        publishedAt: row.publish_task?.completed_at || row.recorded_at || row.stat_time || null,
      })),
    ];
    return buildReviewLoop(records);
  }

  async importPlatformExport(
    tenantId: string,
    input: { filename?: string; contentBase64?: string; platformHint?: string },
    userId?: string,
  ) {
    const filename = String(input?.filename ?? '').trim();
    if (!filename || !EXPORT_EXT.test(filename)) {
      throw new BadRequestException('请上传 csv、xls 或 xlsx 文件');
    }
    const raw = String(input?.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!raw) throw new BadRequestException('没有读到文件内容，请重新选择后再上传');
    let buffer: Buffer;
    try {
      buffer = Buffer.from(raw, 'base64');
    } catch {
      throw new BadRequestException('文件内容无法读取，请重新选择后再上传');
    }
    if (!buffer.length) throw new BadRequestException('文件是空的，请重新导出后再上传');
    if (buffer.length > EXPORT_MAX_BYTES) throw new BadRequestException('文件超过 8MB，请拆分后再上传');

    let tables;
    try {
      tables = readExportTables(filename, buffer);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '无法读取这份表格');
    }
    const sheet = pickBestSheet(tables.sheets);
    if (!sheet.rows.length) throw new BadRequestException('表格里没有可导入的数据行');
    const mapped = mapSheetRows(sheet, filename, input.platformHint);
    if (!mapped.rows.length && mapped.skipped.length) {
      throw new BadRequestException(mapped.skipped[0]?.reason || '没有识别到可导入的作品数据');
    }
    if (!mapped.rows.length) throw new BadRequestException('没有识别到可导入的作品数据');

    const store = (this.prisma as any).platformExportRecord;
    if (!store?.findUnique || !store?.create) throw new BadRequestException('导入存储尚未就绪，请稍后重试');

    let created = 0;
    let updated = 0;
    const skipped = [...mapped.skipped];
    for (const row of mapped.rows) {
      const key = dedupeKey(row);
      try {
        const existing = await store.findUnique({
          where: { tenant_id_platform_dedupe_key: { tenant_id: tenantId, platform: row.platform, dedupe_key: key } },
        });
        const payload = {
          imported_by: userId || null,
          external_id: row.externalId,
          title: row.title,
          title_normalized: row.titleNormalized,
          published_at: row.publishedAt,
          published_day: row.publishedDay,
          views: row.views,
          likes: row.likes,
          comments: row.comments,
          shares: row.shares,
          saves: row.saves,
          completion_rate: row.completionRate,
          avg_play_seconds: row.avgPlaySeconds,
          source_filename: filename,
          extra_metrics: {},
        };
        if (existing) {
          await store.update({ where: { id: existing.id }, data: payload });
          updated += 1;
        } else {
          await store.create({
            data: { tenant_id: tenantId, platform: row.platform, dedupe_key: key, ...payload },
          });
          created += 1;
        }
      } catch {
        skipped.push({ line: 0, reason: `「${row.title}」没有写入成功` });
      }
    }

    const review = await this.reviewLoop(tenantId);
    const platformName = mapped.platformName || platformDisplayName(mapped.platform);
    return {
      platform: mapped.platform,
      platformName,
      encoding: tables.encoding || (tables.kind === 'csv' ? 'utf-8' : tables.kind),
      created,
      updated,
      skipped,
      notice: `识别平台：${platformName}。新增 ${created} 条，更新或去重 ${updated} 条，跳过 ${skipped.length} 行。`,
      review,
    };
  }

  async roiBoard(tenantId: string) {
    const rows = await this.prisma.contentStats.findMany({
      where: { source: { in: ['user', 'wechat_mp'] }, publish_task: { tenant_id: tenantId } },
      include: { publish_task: { include: { content: { select: { id: true, title: true } }, platform_content: { select: { platform: true } } } } },
      orderBy: { recorded_at: 'desc' },
      take: 500,
    });
    const exports = await this.importedExportRows(tenantId);
    if (!rows.length && !exports.length) {
      return {
        available: false,
        notice: '还没有回填或导入的平台数据。请上传各平台后台导出的表格，或在发布记录里填写真实阅读、点赞等指标。',
        platforms: [],
        ranking: [],
        hours: [],
        tags: [],
      };
    }
    const latestByTask = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const prev = latestByTask.get(row.publish_task_id);
      if (!prev || new Date(row.recorded_at || row.stat_time).getTime() >= new Date(prev.recorded_at || prev.stat_time).getTime()) {
        latestByTask.set(row.publish_task_id, row);
      }
    }
    const uniqueRows = [...latestByTask.values()];
    const byPlatform = new Map<string, { platform: string; platformName: string; views: number; likes: number; comments: number; saves: number; shares: number; followers: number; posts: number; engagementRate: number }>();
    const byContent = new Map<string, { contentId: string; title: string; views: number; likes: number; platforms: string[]; platformNames: string[] }>();
    const rememberContent = (contentId: string, title: string, platform: string, views: number, likes: number) => {
      const content = byContent.get(contentId) ?? { contentId, title, views: 0, likes: 0, platforms: [] as string[], platformNames: [] as string[] };
      content.views += views;
      content.likes += likes;
      if (!content.platforms.includes(platform)) {
        content.platforms.push(platform);
        content.platformNames.push(platformLabelZh(platform));
      }
      byContent.set(contentId, content);
    };
    const hours = new Map<number, { hour: number; views: number; posts: number }>();
    for (const row of uniqueRows) {
      const platform = canonicalPlatform(row.publish_task.platform_content?.platform) || row.publish_task.platform_content?.platform || '未标明平台';
      const current = byPlatform.get(platform) ?? { platform, platformName: platformLabelZh(platform), views: 0, likes: 0, comments: 0, saves: 0, shares: 0, followers: 0, posts: 0, engagementRate: 0 };
      current.views += row.views;
      current.likes += row.likes;
      current.comments += row.comments;
      current.saves += row.saves;
      current.shares += row.shares;
      current.followers += row.followers_gained;
      current.posts += 1;
      byPlatform.set(platform, current);
      rememberContent(row.publish_task.content.id, row.publish_task.content.title || '未命名内容', platform, row.views, row.likes);
      const stamp = row.recorded_at || row.publish_task.completed_at || row.stat_time;
      const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' }).format(stamp));
      const bucket = hours.get(hour) ?? { hour, views: 0, posts: 0 };
      bucket.views += row.views;
      bucket.posts += 1;
      hours.set(hour, bucket);
    }
    for (const row of exports) {
      const platform = canonicalPlatform(row.platform) || row.platform || '未标明平台';
      const current = byPlatform.get(platform) ?? { platform, platformName: platformLabelZh(platform), views: 0, likes: 0, comments: 0, saves: 0, shares: 0, followers: 0, posts: 0, engagementRate: 0 };
      current.views += row.views;
      current.likes += row.likes;
      current.comments += row.comments;
      current.saves += row.saves;
      current.shares += row.shares;
      current.posts += 1;
      byPlatform.set(platform, current);
      rememberContent(`export:${row.id}`, row.title || '未命名内容', platform, row.views, row.likes);
      if (row.published_at) {
        const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' }).format(row.published_at));
        const bucket = hours.get(hour) ?? { hour, views: 0, posts: 0 };
        bucket.views += row.views;
        bucket.posts += 1;
        hours.set(hour, bucket);
      }
    }
    const platforms = [...byPlatform.values()]
      .map((row) => ({
        ...row,
        engagementRate: row.views > 0 ? Number((((row.likes + row.comments + row.saves + row.shares) / row.views) * 100).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.views - a.views);
    return {
      available: true,
      notice: '以下数字全部来自你回填或导入的真实指标。',
      platforms,
      ranking: [...byContent.values()].sort((a, b) => b.views - a.views).slice(0, 20),
      hours: [...hours.values()].sort((a, b) => a.hour - b.hour),
      tags: [],
    };
  }

  async nextTopics(tenantId: string) {
    const review = await this.reviewLoop(tenantId);
    if (!review.available) {
      return { available: false, notice: review.notice, topics: [] as Array<{ title: string; reason: string }>, engine: 'data' };
    }
    return {
      available: true,
      notice: '选题建议只根据已导入或已回填的真实数据整理，打开页面不会调用模型。',
      topics: review.topics,
      engine: 'data',
      review,
    };
  }

  async nextTopicsDeep(tenantId: string) {
    const review = await this.reviewLoop(tenantId);
    if (!review.available) {
      return { available: false, notice: review.notice, topics: [] as Array<{ title: string; reason: string }> };
    }
    if (this.ai && textRewriteConfigured(process.env)) {
      try {
        const generated = await this.ai.generateText({
          prompt: [
            '根据下面真实回流数据，给出 3 条具体可执行的中文下一篇选题建议。',
            '不要编造播放、涨粉或未出现的平台。只输出 JSON：{"topics":[{"title":"...","reason":"..."}]}',
            JSON.stringify({ topTopics: review.topTopics, weakPatterns: review.weakPatterns }),
          ].join('\n'),
          maxTokens: 800,
          temperature: 0.4,
          route: 'title',
        });
        await recordTextCostSafe(this.prisma, tenantId, generated, 'next_topics');
        const raw = String(generated.content ?? '');
        const start = raw.indexOf('{');
        const end = raw.lastIndexOf('}');
        const parsed = start >= 0 && end > start ? JSON.parse(raw.slice(start, end + 1)) : null;
        const topics = Array.isArray(parsed?.topics)
          ? parsed.topics.map((item: any) => ({ title: String(item?.title ?? '').trim(), reason: String(item?.reason ?? '').trim() })).filter((item: { title: string; reason: string }) => item.title && item.reason).slice(0, 3)
          : [];
        if (topics.length) {
          return { available: true, notice: '深度策略根据已导入的真实数据由模型整理，不会编造播放或涨粉。', topics, engine: 'deepseek' };
        }
      } catch {
        /* 模型不可用时回退到规则建议 */
      }
    }
    return { available: true, notice: '深度策略暂时不可用，下面仍是根据真实数据整理的选题。', topics: review.topics, engine: 'data' };
  }
}
