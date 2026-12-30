import { Injectable, NotFoundException, BadRequestException, ForbiddenException, HttpException, InternalServerErrorException, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { PublishQueueService } from '../../queue/publish-queue.service';
import { TenantService, accountLimitMessage } from '../tenant/tenant.service';
import { AdapterRegistry } from './adapters/adapter.registry';
import { ConfigService } from '@nestjs/config';
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { evaluateInternationalContent } from '../../common/international-content-compliance';
import { isRealNameRequiredForPublish } from '../auth/real-name/real-name.verifier';
import { labelAiGeneratedText, aiTextLabel, aigcProviderCode } from '../../common/ai-content-label';
import { markdownToPlainText } from '../../common/plain-markdown';
import { domesticExplicitLabelBlock } from '../ai/compliance/rules/domestic-explicit-label';
import { canonicalPlatform } from '../../common/platform-canonical';
import { MANUAL_DONE, MANUAL_PENDING, MANUAL_PLATFORMS, isManualPlatform, normalizeManualPostUrl } from './manual-publish';
import { submitWechatFreePublish, wechatMpReady, WECHAT_MP_AUTH_HINT } from './wechat-mp-freepublish';
import { officialChannelStatus } from './adapters/official-runtime';
import { PUBLISH_LOG_MAX_ROWS, PublishTaskFilter, channelUnavailableReason, publishTaskWhere, publishTasksToCsv } from './publish-log';
import { adaptBodyForPlatform } from '../ai/platform-adaptation';
import { sanitizeHashtags, stripBlockedHashtags } from '../ai/hashtags';
import { stripDomesticPlatformPrefix } from '../../common/platform-prefix';
import { REVIEWER_ROLES, SELF_CONFIRM_LABEL } from '../content/content.service';
import { SAME_MINUTE_CONFLICT } from './reschedule';
import { bulkPublishBlockReason } from './bulk-identical';
import { WebhookService } from '../developer/webhook.service';
import { RagPolicyService } from '../ai/rag-policy.service';
import { PUBLISH_MONTHLY_QUOTA_MESSAGE, publishQuotaExceededException } from '../../common/quota-error';
import { manualKitTitle } from './manual-kit-title';
import { matchPlatformImage, type PlatformImage } from '../ai/platform-images';
import { CN_PLANS } from '../billing/plans.constant';
import { effectiveEntitlements } from '../billing/effective-limits';

@Injectable()
export class PublishService {
  private readonly logger = new Logger(PublishService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly publishQueue: PublishQueueService,
    private readonly tenantService: TenantService,
    private readonly adapterRegistry: AdapterRegistry,
    private readonly config: ConfigService,
    @Optional() private readonly webhooks?: WebhookService,
    @Optional() private readonly rag?: RagPolicyService,
  ) {}

  /**
   * 发布信息类服务要求实名：REAL_NAME_REQUIRED_FOR_PUBLISH 打开时，必须已验证手机号并完成实名认证。
   * 实名认证服务是外部资质、尚未接入，所以打开开关后在接入之前没有人能发布——这是刻意的。
   */
  private async assertRealNameIfRequired(userId: string): Promise<void> {
    if (!isRealNameRequiredForPublish(this.config.get('REAL_NAME_REQUIRED_FOR_PUBLISH'))) return;
    const user = (await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone_verified: true, status: true, real_name_verified: true } as any,
    })) as any;
    if (!user || user.status !== 'active') throw new ForbiddenException('账号不存在或已注销');
    if (!user.phone_verified) {
      throw new ForbiddenException({ code: 'PHONE_REQUIRED', message: '发布内容前请先绑定并验证手机号' });
    }
    if (!user.real_name_verified) {
      throw new ForbiddenException({ code: 'REAL_NAME_REQUIRED', message: '发布内容前需要完成实名认证' });
    }
  }

  async createTask(tenantId: string, userId: string, data: {
    contentId: string;
    platformAccountIds: string[];
    publishType: 'immediate' | 'scheduled';
    scheduledAt?: Date;
    riskAcknowledged?: boolean;
    humanConfirmed?: boolean;
  }) {
    if (!['immediate', 'scheduled'].includes(data.publishType)) throw new BadRequestException('发布类型无效');
    const accountIds = [...new Set(data.platformAccountIds || [])];
    if (!accountIds.length) throw new BadRequestException('请至少选择一个平台账号');
    if (accountIds.length !== data.platformAccountIds.length) throw new BadRequestException('平台账号不能重复');
    const scheduledAt = data.scheduledAt ? new Date(data.scheduledAt) : undefined;
    if (data.publishType === 'scheduled' && (!scheduledAt || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now())) {
      throw new BadRequestException('定时发布时间必须晚于当前时间');
    }
    await this.assertRealNameIfRequired(userId);
    // 检查内容是否存在且已审核通过
    const content = await this.prisma.content.findFirst({
      where: { id: data.contentId, tenant_id: tenantId },
    });

    if (!content) {
      throw new NotFoundException('内容不存在');
    }

    if (content.status !== 'approved' && content.status !== 'published') {
      const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
      const planId = effectiveEntitlements(tenant ?? { plan: 'free' }).plan;
      const plan = CN_PLANS.find((item) => item.id === planId);
      if (plan?.approvalWorkflow) throw new BadRequestException('团队版发布前需要另一位成员审批通过');
      throw new BadRequestException('内容未通过审核');
    }

    await this.assertDomesticCompliance(
      [content.title, content.body, content.body_html].filter(Boolean).join('\n'),
      data.riskAcknowledged === true,
    );

    // 检查配额
    // 一次发到 N 个账号计 N 条；按北京时间自然月计数（见 TenantService.currentUsageStats）。
    const canPublish = await this.tenantService.checkQuota(tenantId, 'publish', accountIds.length);
    if (!canPublish) throw publishQuotaExceededException(PUBLISH_MONTHLY_QUOTA_MESSAGE);

    // 平台账号数按套餐限制（主人 2026-11-23 定）：套餐到期或降档后，超出上限的账号不能再新建发布任务。
    const allowance = await this.tenantService.accountAllowance(tenantId);
    if (allowance.allowedIds) {
      const over = accountIds.filter((id) => !allowance.allowedIds!.has(id));
      if (over.length) throw new ForbiddenException(`${accountLimitMessage(allowance.limit, allowance.used)}超出名额的账号这次不能发布。`);
    }

    // 在写入任何任务前一次性验证所有账号与真实适配器能力，避免批量部分成功。
    const accounts = await Promise.all(
      accountIds.map(async (accountId) => {
        const account = await this.prisma.platformAccount.findFirst({
          where: { id: accountId, tenant_id: tenantId },
        });
        if (!account || account.status !== 'active') {
          throw new NotFoundException(`平台账号不存在或已禁用: ${accountId}`);
        }
        let adapter;
        try { adapter = this.adapterRegistry.get(account.platform); }
        catch { throw new BadRequestException(channelUnavailableReason(account.platform, 'no_adapter', 'create')); }
        if (!adapter.isLive) throw new BadRequestException(channelUnavailableReason(account.platform, 'not_live', 'create'));
        return account;
      }),
    );

    const region = this.config.get<string>('MARKET_REGION', 'cn') === 'global' ? 'global' as const : 'cn' as const;
    const snapshots = new Map<string, string>();
    if (accounts.length >= 2) {
      const items = accounts.map((account) => {
        const variant = adaptBodyForPlatform(content.body || '', account.platform, content.title || '', '', { titles: content.title ? [content.title] : [] });
        const snapshot = content.source === 'ai' ? labelAiGeneratedText(variant.body) : variant.body;
        snapshots.set(account.id, snapshot);
        return { key: `${account.platform}:${account.id}`, body: snapshot };
      });
      const blocked = bulkPublishBlockReason(items, data.humanConfirmed === true, region);
      if (blocked) throw new BadRequestException(blocked);
    }

    const tasks = await Promise.all(
      accounts.map(async (account) => {
        const scheduledTime = data.publishType === 'scheduled' && scheduledAt
          ? scheduledAt
          : new Date();

        let platformContentId: string | undefined;
        const snapshot = snapshots.get(account.id);
        if (snapshot) {
          const platform = canonicalPlatform(account.platform) || account.platform;
          const platformContent = await this.prisma.platformContent.upsert({
            where: { content_id_platform: { content_id: content.id, platform } },
            create: { content_id: content.id, platform, title: content.title, body: snapshot, cover_url: content.cover_url },
            update: { title: content.title, body: snapshot, cover_url: content.cover_url },
          });
          platformContentId = platformContent.id;
        }

        const task = await this.prisma.publishTask.create({
          data: {
            tenant_id: tenantId,
            content_id: data.contentId,
            platform_account_id: account.id,
            ...(platformContentId ? { platform_content_id: platformContentId } : {}),
            created_by: userId,
            publish_type: data.publishType,
            scheduled_at: scheduledTime,
            status: 'queued',
            queued_at: new Date(),
          },
        });

        try {
          const delay = Math.max(0, scheduledTime.getTime() - Date.now());
          await this.publishQueue.addPublishTask({
            taskId: task.id,
            contentId: data.contentId,
            platformAccountId: account.id,
            platform: account.platform,
            scheduledAt: scheduledTime,
          }, delay);
        } catch (error) {
          await this.prisma.publishTask.update({ where: { id: task.id }, data: { status: 'failed', error_code: 'QUEUE_UNAVAILABLE', error_message: '发布队列暂时不可用' } });
          throw new InternalServerErrorException('发布队列暂时不可用，任务未进入发布流程');
        }

        return task;
      })
    );

    // 增加使用量统计
    await this.tenantService.incrementUsage(tenantId, 'publish', tasks.length);

    return tasks;
  }

  /** 发布前的共同检查：内容存在、已审核通过、过国内版合规检查。 */
  private async loadPublishableContent(tenantId: string, contentId: string, riskAcknowledged = false) {
    const content = await this.prisma.content.findFirst({ where: { id: contentId, tenant_id: tenantId } });
    if (!content) throw new NotFoundException('内容不存在');
    if (content.status !== 'approved' && content.status !== 'published') throw new BadRequestException('内容未通过审核');
    await this.assertDomesticCompliance(
      [content.title, content.body, content.body_html].filter(Boolean).join('\n'),
      riskAcknowledged,
    );
    return content;
  }

  /**
   * 国内发布前检查。明确违规直接拒绝。资料过期（保守模式）时，
   * “可能有风险”不停止生成，但发布前必须由用户确认已自行核对。
   */
  private async assertDomesticCompliance(text: string, riskAcknowledged = false): Promise<void> {
    const region = this.config.get<string>('MARKET_REGION', 'cn');
    if (region === 'global') {
      // 国际版：美国 FTC/FDA 与英国 CAP Code 关键词筛查。明确违规拒绝；风险提示需用户确认已自行核对。
      const intl = evaluateInternationalContent(text);
      if (!intl.passed) {
        throw new BadRequestException({
          code: 'CONTENT_COMPLIANCE_BLOCKED',
          message: 'This content did not pass the pre-publish check. Edit it and try again. This is not legal advice.',
          ruleSetVersion: intl.ruleSetVersion,
          level: intl.level,
          disclaimer: intl.disclaimer,
          hits: intl.hits,
        });
      }
      const intlReview = intl.hits.filter((hit) => hit.severity === 'review');
      if (intlReview.length && !riskAcknowledged) {
        throw new BadRequestException({
          code: 'COMPLIANCE_RISK_ACK_REQUIRED',
          message: 'The check found possible risks. Confirm you have reviewed them yourself before publishing. This is not legal advice.',
          ruleSetVersion: intl.ruleSetVersion,
          level: intl.level,
          disclaimer: intl.disclaimer,
          hits: intlReview,
        });
      }
      return;
    }
    if (region !== 'cn') return;
    let conservative = false;
    try {
      conservative = !!(await this.rag?.freshnessReport())?.needsReview;
    } catch {
      conservative = false;
    }
    const compliance = evaluateDomesticContent(text, { conservative });
    if (!compliance.passed) {
      throw new BadRequestException({
        code: 'CONTENT_COMPLIANCE_BLOCKED',
        message: '内容未通过国内版发布前检查。这不是法律意见。',
        ruleSetVersion: compliance.ruleSetVersion,
        level: compliance.level,
        disclaimer: compliance.disclaimer,
        hits: compliance.hits,
      });
    }
    const review = compliance.hits.filter((hit) => hit.severity === 'review');
    if (conservative && review.length && !riskAcknowledged) {
      throw new BadRequestException({
        code: 'COMPLIANCE_RISK_ACK_REQUIRED',
        message: '规则资料已过期，本次按更严格的标准提示风险。确认你已自行核对后才能发布。这不是法律意见。',
        ruleSetVersion: compliance.ruleSetVersion,
        level: compliance.level,
        disclaimer: compliance.disclaimer,
        hits: review,
      });
    }
  }

  channelStatus() {
    return {
      wechatMp: wechatMpReady(),
      manualPlatforms: Object.keys(MANUAL_PLATFORMS),
      official: officialChannelStatus(),
    };
  }

  /** 公众号 freepublish。没配企业认证时直接拒绝，不创建代发任务。 */
  async publishWechatMp(tenantId: string, userId: string, data: { contentId: string; mediaId?: string; riskAcknowledged?: boolean }) {
    const ready = wechatMpReady();
    if (!ready.ready) throw new BadRequestException(ready.hint);
    if (!data.contentId) throw new BadRequestException('请选择要发布的内容');
    await this.assertRealNameIfRequired(userId);
    await this.loadPublishableContent(tenantId, data.contentId, data.riskAcknowledged === true);
    const result = await submitWechatFreePublish({ mediaId: data.mediaId });
    if (!result.ok) throw new BadRequestException(result.message);
    return { platform: 'wechat_mp', publishId: result.publishId };
  }

  /**
   * 人工确认发布：抖音、小红书、B站、视频号、微博、知乎。不进发布队列、不调用平台接口，
   * 只记录任务（manual_pending），由用户复制文案、下载封面后自己到平台发出。
   * 计入每月发布条数（与自动发布同一口径）。
   */
  /**
   * 单人工作区没有别的审核人时，所有者（或内容作者本人）可以直接创建人工确认排期，
   * 不走「作者不能审核自己」那条 403。多人团队仍必须先由其他审核人通过。
   */
  private async allowSoloManualSchedule(tenantId: string, userId: string, content: { created_by?: string | null }): Promise<boolean> {
    const users = (this.prisma as { user?: { count?: (args: unknown) => Promise<number>; findUnique?: (args: unknown) => Promise<{ role?: string } | null> } }).user;
    if (typeof users?.count !== 'function') return false;
    const otherReviewers = await users.count({
      where: { tenant_id: tenantId, status: 'active', role: { in: [...REVIEWER_ROLES] }, id: { not: userId } },
    });
    if (otherReviewers > 0) return false;
    let role = '';
    if (typeof users.findUnique === 'function') {
      const me = await users.findUnique({ where: { id: userId }, select: { role: true } });
      role = me?.role ?? '';
    }
    if (role === 'owner') return true;
    return Boolean(content.created_by && content.created_by === userId);
  }

  private async markSoloSelfConfirm(contentId: string, userId: string): Promise<void> {
    const update = this.prisma.content?.update;
    if (typeof update !== 'function') return;
    const comment = `${SELF_CONFIRM_LABEL}（人工确认发布，不是自动发布）`;
    try {
      await update({
        where: { id: contentId },
        data: { status: 'approved', reviewed_by: userId, reviewed_at: new Date(), review_comment: comment },
      });
      const log = (this.prisma as { reviewLog?: { create?: (args: unknown) => Promise<unknown> } }).reviewLog?.create;
      if (typeof log === 'function') {
        await log({ data: { content_id: contentId, reviewer_id: userId, action: 'self_confirm', comment } });
      }
    } catch {
      // 留痕失败不阻断排期。这里不调用 review()，避免 403「不能审核自己」。
    }
  }

  private async loadManualContent(tenantId: string, userId: string, contentId: string, riskAcknowledged: boolean) {
    const content = await this.prisma.content.findFirst({ where: { id: contentId, tenant_id: tenantId } });
    if (!content) throw new NotFoundException('内容不存在');
    const approved = content.status === 'approved' || content.status === 'published';
    if (!approved) {
      const solo = await this.allowSoloManualSchedule(tenantId, userId, content);
      if (!solo) {
        throw new BadRequestException('内容未通过审核。工作区里还有其他审核人时，请让他们审核通过后再创建人工确认发布任务。这不是自动发布。');
      }
      await this.markSoloSelfConfirm(content.id, userId);
    }
    await this.assertDomesticCompliance(
      [content.title, content.body, content.body_html].filter(Boolean).join('\n'),
      riskAcknowledged,
    );
    return content;
  }

  async createManualTasks(tenantId: string, userId: string, data: { contentId: string; platforms: string[]; scheduledAt?: Date; riskAcknowledged?: boolean }) {
    const platforms = [...new Set((data.platforms || []).map((item) => canonicalPlatform(item) || item))];
    if (!platforms.length) throw new BadRequestException('请至少选择一个平台');
    const unsupported = platforms.filter((p) => !isManualPlatform(p));
    if (unsupported.length) throw new BadRequestException('人工确认发布支持抖音、小红书、B站、视频号、微博、知乎、公众号、头条号、百家号、快手。这里只创建人工确认任务，不会一键自动发布');
    let scheduledAt: Date | null = null;
    if (data.scheduledAt) {
      scheduledAt = new Date(data.scheduledAt);
      if (Number.isNaN(scheduledAt.getTime())) throw new BadRequestException('计划发布时间格式不正确');
    }
    await this.assertRealNameIfRequired(userId);
    const content = await this.loadManualContent(tenantId, userId, data.contentId, data.riskAcknowledged === true);
    if (!(await this.tenantService.checkQuota(tenantId, 'publish', platforms.length))) {
      throw publishQuotaExceededException(PUBLISH_MONTHLY_QUOTA_MESSAGE);
    }
    const aiGenerated = content.source === 'ai';
    const body = content.body || '';
    const snapshots = platforms.map((platform) => {
      const variant = adaptBodyForPlatform(body, platform, content.title || '', '', { titles: content.title ? [content.title] : [] });
      const snapshot = aiGenerated ? labelAiGeneratedText(variant.body) : variant.body;
      const title = manualKitTitle({
        platform,
        aiParams: content.ai_params,
        primaryTitle: content.title,
        snapshotTitle: variant.title,
      });
      return { platform, snapshot, title: stripDomesticPlatformPrefix(title) };
    });
    const region = this.config.get<string>('MARKET_REGION', 'cn') === 'global' ? 'global' as const : 'cn' as const;
    if (region === 'cn') {
      for (const item of snapshots) {
        const labelBlock = domesticExplicitLabelBlock(item.snapshot, aiGenerated);
        if (labelBlock) {
          throw new BadRequestException({ code: labelBlock.code, message: labelBlock.message, issues: labelBlock.issues });
        }
      }
    }
    const blocked = bulkPublishBlockReason(
      snapshots.map((item) => ({ key: item.platform, body: item.snapshot })),
      true,
      region,
    );
    if (blocked) throw new BadRequestException(blocked);
    const tasks = [];
    for (const { platform, snapshot, title } of snapshots) {
      // 按平台留一份文案快照（AI 生成的内容必须带显式标识）
      // 批2/批3：按平台改写后的正文快照（抖音/B站也是人工确认发布，不是自动发布）
      const platformContent = await this.prisma.platformContent.upsert({
        where: { content_id_platform: { content_id: content.id, platform } },
        create: { content_id: content.id, platform: canonicalPlatform(platform) || platform, title, body: snapshot, cover_url: content.cover_url },
        update: { title, body: snapshot, cover_url: content.cover_url },
      });
      tasks.push(await this.prisma.publishTask.create({
        data: {
          tenant_id: tenantId,
          content_id: content.id,
          platform_content_id: platformContent.id,
          created_by: userId,
          publish_type: 'manual',
          scheduled_at: scheduledAt,
          status: MANUAL_PENDING,
        },
      }));
    }
    await this.tenantService.incrementUsage(tenantId, 'publish', tasks.length);
    return tasks;
  }

  /** 「复制文案」「下载封面」用的发布素材。 */
  async getManualKit(taskId: string, tenantId: string) {
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId },
      include: { content: { select: { title: true, body: true, cover_url: true, source: true, ai_params: true } }, platform_content: true },
    });
    if (!task) throw new NotFoundException('任务不存在');
    const platform = task.platform_content?.platform ?? '';
    if (!isManualPlatform(platform)) throw new BadRequestException('该任务不是人工确认发布任务');
    const aiGenerated = task.content?.source === 'ai';
    const rawBody = task.platform_content?.body ?? task.content?.body ?? '';
    const labeled = aiGenerated ? labelAiGeneratedText(rawBody) : rawBody;
    const plain = this.config.get<string>('MARKET_REGION', 'cn') === 'global' ? labeled : markdownToPlainText(labeled);
    const body = this.config.get<string>('MARKET_REGION', 'cn') === 'global' ? labeled : stripBlockedHashtags(plain);
    if (this.config.get<string>('MARKET_REGION', 'cn') !== 'global') {
      const labelBlock = domesticExplicitLabelBlock(body, aiGenerated);
      if (labelBlock) {
        throw new BadRequestException({ code: labelBlock.code, message: labelBlock.message, issues: labelBlock.issues });
      }
    }
    return {
      platform,
      platformName: MANUAL_PLATFORMS[platform].name,
      guide: MANUAL_PLATFORMS[platform].guide,
      title: manualKitTitle({
        platform,
        aiParams: task.content?.ai_params,
        primaryTitle: task.content?.title,
        snapshotTitle: task.platform_content?.title,
      }),
      // AI 生成的内容：复制出去的文案必须带「AI 生成」显式标识，不能弱化
      body,
      coverUrl: task.platform_content?.cover_url ?? task.content?.cover_url ?? null,
      images: (() => {
        const raw = (task.content?.ai_params as { images?: PlatformImage[] } | null | undefined)?.images;
        return Array.isArray(raw) ? raw.filter((image) => image && !image.blocked && image.url) : [];
      })(),
      coverImageUrl: (() => {
        const raw = (task.content?.ai_params as { images?: PlatformImage[] } | null | undefined)?.images;
        const matched = Array.isArray(raw) ? matchPlatformImage(raw.filter((image) => image && !image.blocked && image.url), platform) : undefined;
        return matched?.url || task.platform_content?.cover_url || task.content?.cover_url || null;
      })(),
      aiGenerated,
      aiLabel: aiGenerated ? aiTextLabel() : null,
      hashtags: sanitizeHashtags(body.match(/#[^\s#]{1,30}/g) ?? []).slice(0, 5),
      // 隐式标识要素：下载封面时写入图片元数据
      contentId: task.content_id,
      providerCode: aigcProviderCode(),
      status: task.status,
      postUrl: task.platform_post_url,
      videos: await this.completedVideos(task.content_id, tenantId),
    };
  }

  /** 已完成的短视频，跟封面一起放进人工发布素材。没有这张表时返回空数组。 */
  private async completedVideos(contentId: string | null | undefined, tenantId: string) {
    const videoJob = (this.prisma as unknown as { videoJob?: { findMany: (args: unknown) => Promise<Array<Record<string, unknown>>> } }).videoJob;
    if (!contentId || !videoJob) return [];
    try {
      const rows = await videoJob.findMany({
        where: { tenant_id: tenantId, content_id: contentId, status: 'completed' },
        orderBy: { created_at: 'desc' },
        take: 8,
      });
      return rows.map((row) => ({
        id: String(row.id ?? ''),
        durationSeconds: Number(row.duration_seconds ?? 0),
        aspectRatio: String(row.aspect_ratio ?? ''),
        posterUrl: typeof row.poster_url === 'string' ? row.poster_url : null,
        videoUrl: typeof row.video_url === 'string' ? row.video_url : null,
        aiGeneratedLabel: typeof row.ai_generated_label === 'string' && row.ai_generated_label ? row.ai_generated_label : '本视频由 AI 生成',
        status: String(row.status ?? ''),
      }));
    } catch {
      return [];
    }
  }

  /** 用户确认已在平台手动发布；可回填作品链接（只保存，不抓取）。 */
  async confirmManualPublished(taskId: string, tenantId: string, postUrl?: string, userId?: string) {
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId },
      include: { platform_content: { select: { platform: true } } },
    });
    if (!task) throw new NotFoundException('任务不存在');
    const platform = task.platform_content?.platform ?? '';
    if (!isManualPlatform(platform)) throw new BadRequestException('该任务不是人工确认发布任务');
    if (task.status !== MANUAL_PENDING && task.status !== MANUAL_DONE) throw new BadRequestException('当前状态不能标记为已手动发布');
    let url: string | null;
    try {
      url = normalizeManualPostUrl(platform, postUrl);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '作品链接格式不正确');
    }
    const updated = await this.prisma.publishTask.update({
      where: { id: taskId },
      data: { status: MANUAL_DONE, platform_post_url: url ?? task.platform_post_url ?? null, completed_at: task.completed_at ?? new Date() },
    });
    const markPublished = this.prisma.content?.update;
    if (task.content_id && typeof markPublished === 'function') {
      try {
        await markPublished({ where: { id: task.content_id }, data: { status: 'published', updated_at: new Date() } });
      } catch { /* 内容状态回写失败不影响「我已手动发布」 */ }
    }
    // 批3 Webhook：人工确认完成也算 publish.task.success（manual:true 标明非自动发布）
    void this.webhooks?.dispatch(tenantId, 'publish.task.success', { task_id: taskId, platform, post_url: url ?? null, manual: true });
    try {
      await (this.prisma as any).activityLog.create({
        data: { tenant_id: tenantId, user_id: userId || null, action: 'publish.manual_done', resource_type: 'publish_task', resource_id: taskId, details: { platform } },
      });
    } catch { /* 记下动态失败不影响确认结果 */ }
    return updated;
  }

  /**
   * 发布任务列表。筛选（关键词、平台、状态、日期）与导出共用 publishTaskWhere，
   * 只查当前工作区自己的任务。
   */
  async getTasks(tenantId: string, options: { filter?: PublishTaskFilter; status?: string; page?: number; pageSize?: number }) {
    const { page = 1, pageSize = 20 } = options;
    const skip = (page - 1) * pageSize;

    const filter: PublishTaskFilter = { ...(options.filter ?? {}) };
    if (options.status && !filter.statuses) filter.statuses = [options.status];
    const where = publishTaskWhere(tenantId, filter);

    const [tasks, total] = await Promise.all([
      this.prisma.publishTask.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { created_at: 'desc' },
        include: {
          content: { select: { title: true } },
          platform_account: { select: { platform: true, account_name: true, account_nickname: true } },
          platform_content: { select: { platform: true } },
        },
      }),
      this.prisma.publishTask.count({ where }),
    ]);

    return {
      tasks,
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  /**
   * 导出发布日志（CSV，中文表头）：只含当前工作区的任务，与列表同一筛选条件。
   * 超过上限时只导出最新的 PUBLISH_LOG_MAX_ROWS 条，并在返回里标明被截断。
   */
  async exportTasksCsv(tenantId: string, filter: PublishTaskFilter): Promise<{ csv: string; rows: number; truncated: boolean }> {
    const where = publishTaskWhere(tenantId, filter);
    const tasks = await this.prisma.publishTask.findMany({
      where,
      take: PUBLISH_LOG_MAX_ROWS + 1,
      orderBy: { created_at: 'desc' },
      include: {
        content: { select: { title: true } },
        platform_account: { select: { platform: true, account_name: true, account_nickname: true } },
        platform_content: { select: { platform: true } },
      },
    });
    const truncated = tasks.length > PUBLISH_LOG_MAX_ROWS;
    const rows = truncated ? tasks.slice(0, PUBLISH_LOG_MAX_ROWS) : tasks;
    return { csv: publishTasksToCsv(rows), rows: rows.length, truncated };
  }

  /**
   * 批量重试：逐条走 retryTask（同样只认本工作区、只认失败任务、通道未接入的照样拒绝），
   * 不因为一条失败就整批回滚；返回每条的结果和中文原因。
   */
  async retryTasks(taskIds: string[], tenantId: string) {
    const ids = [...new Set((taskIds || []).map(String))];
    if (!ids.length) throw new BadRequestException('请选择要重试的任务');
    if (ids.length > 50) throw new BadRequestException('一次最多重试 50 条任务');
    const results: Array<{ id: string; ok: boolean; reason?: string }> = [];
    for (const id of ids) {
      try {
        await this.retryTask(id, tenantId);
        results.push({ id, ok: true });
      } catch (error) {
        const reason = error instanceof HttpException ? this.httpReason(error) : '暂时无法重试';
        results.push({ id, ok: false, reason });
      }
    }
    return { requested: ids.length, retried: results.filter((r) => r.ok).length, results };
  }

  private httpReason(error: HttpException): string {
    const body: any = error.getResponse();
    const message = typeof body === 'string' ? body : Array.isArray(body?.message) ? body.message[0] : body?.message;
    return typeof message === 'string' && /[一-鿿]/.test(message) ? message : '暂时无法重试';
  }

  async retryTask(taskId: string, tenantId: string) {
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId },
      include: { platform_account: true },
    });

    if (!task) {
      throw new NotFoundException('任务不存在');
    }

    if (task.status !== 'failed') {
      throw new BadRequestException('只有失败的任务可以重试');
    }

    if (!task.platform_account_id || !task.platform_account) {
      throw new BadRequestException(channelUnavailableReason(null, 'no_account', 'retry'));
    }

    let adapter;
    try { adapter = this.adapterRegistry.get(task.platform_account.platform); }
    catch { throw new BadRequestException(channelUnavailableReason(task.platform_account.platform, 'no_adapter', 'retry')); }
    if (!adapter.isLive) throw new BadRequestException(channelUnavailableReason(task.platform_account.platform, 'not_live', 'retry'));

    await this.prisma.publishTask.update({ where: { id: taskId }, data: { status: 'queued', retry_count: { increment: 1 }, started_at: null, completed_at: null, error_code: null, error_message: null } });
    try {
      await this.publishQueue.retryPublishTask({ taskId: task.id, contentId: task.content_id, platformAccountId: task.platform_account_id, platform: task.platform_account.platform });
    } catch {
      await this.prisma.publishTask.update({ where: { id: taskId }, data: { status: 'failed', error_code: 'QUEUE_UNAVAILABLE', error_message: '发布队列暂时不可用' } });
      throw new InternalServerErrorException('发布队列暂时不可用，任务未重新进入发布流程');
    }

    return { success: true, message: '任务已重新加入队列' };
  }

  async cancelTask(taskId: string, tenantId: string) {
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId },
    });

    if (!task) {
      throw new NotFoundException('任务不存在');
    }

    if (!['pending', 'queued', 'failed', MANUAL_PENDING].includes(task.status)) {
      throw new BadRequestException('当前状态无法取消');
    }

    return this.prisma.publishTask.update({
      where: { id: taskId },
      data: { status: 'cancelled' },
    });
  }

  async recordWechatStats(tenantId: string, taskId: string, row: { views: number; shares: number; followers: number }) {
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId },
      include: { platform_content: { select: { platform: true } } },
    });
    if (!task || task.platform_content?.platform !== 'wechat_mp') throw new NotFoundException('没有可回填的公众号任务');
    return this.prisma.contentStats.create({
      data: {
        publish_task_id: taskId,
        views: row.views,
        shares: row.shares,
        followers_gained: row.followers,
        source: 'wechat_mp',
        recorded_at: new Date(),
      },
    });
  }

  async rescheduleTask(taskId: string, tenantId: string, userId: string, scheduledAt: string) {
    const at = new Date(scheduledAt);
    if (!Number.isFinite(at.getTime())) throw new BadRequestException('请选择有效的发布时间');
    const task = await this.prisma.publishTask.findFirst({
      where: { id: taskId, tenant_id: tenantId },
      include: { platform_content: { select: { platform: true } } },
    });
    if (!task) throw new NotFoundException('任务不存在');
    if (task.status === 'published' || task.status === 'manual_done') throw new BadRequestException('已发布的任务不能改期');
    if (task.platform_account_id) {
      const start = new Date(Math.floor(at.getTime() / 60000) * 60000);
      const end = new Date(start.getTime() + 60000);
      const clash = await this.prisma.publishTask.findFirst({
        where: {
          tenant_id: tenantId,
          id: { not: taskId },
          platform_account_id: task.platform_account_id,
          scheduled_at: { gte: start, lt: end },
          status: { notIn: ['cancelled', 'failed'] },
        },
      });
      if (clash) throw new BadRequestException(SAME_MINUTE_CONFLICT);
    } else if (task.platform_content?.platform) {
      const start = new Date(Math.floor(at.getTime() / 60000) * 60000);
      const end = new Date(start.getTime() + 60000);
      const clash = await this.prisma.publishTask.findFirst({
        where: {
          tenant_id: tenantId,
          id: { not: taskId },
          platform_account_id: null,
          platform_content: { platform: task.platform_content.platform },
          scheduled_at: { gte: start, lt: end },
          status: { notIn: ['cancelled', 'failed'] },
        },
      });
      if (clash) throw new BadRequestException(SAME_MINUTE_CONFLICT);
    }
    const updated = await this.prisma.publishTask.update({ where: { id: taskId }, data: { scheduled_at: at } });
    try {
      await (this.prisma as any).activityLog.create({
        data: { tenant_id: tenantId, user_id: userId, action: 'publish.reschedule', resource_type: 'publish_task', resource_id: taskId, details: { scheduled_at: at.toISOString() } },
      });
    } catch { /* 审计写失败不阻断改期 */ }
    return updated;
  }

  async createPlaceholder(tenantId: string, userId: string, input: { title?: string; platform?: string; scheduledAt?: string; accountId?: string }) {
    const title = String(input.title ?? '').trim().slice(0, 80);
    const platform = canonicalPlatform(String(input.platform ?? '').trim()) || String(input.platform ?? '').trim();
    const accountId = String(input.accountId ?? '').trim();
    const at = new Date(String(input.scheduledAt ?? ''));
    if (!title) throw new BadRequestException('请填写占位标题');
    if (!platform) throw new BadRequestException('请选择平台');
    if (!Number.isFinite(at.getTime())) throw new BadRequestException('请选择日期');
    const start = new Date(Math.floor(at.getTime() / 60000) * 60000);
    const end = new Date(start.getTime() + 60000);
    const clash = await this.prisma.publishTask.findFirst({
      where: {
        tenant_id: tenantId,
        scheduled_at: { gte: start, lt: end },
        status: { notIn: ['cancelled', 'failed'] },
        ...(accountId
          ? { platform_account_id: accountId }
          : { platform_account_id: null, platform_content: { platform } }),
      },
    });
    if (clash) throw new BadRequestException(SAME_MINUTE_CONFLICT);
    const content = await this.prisma.content.create({
      data: { tenant_id: tenantId, created_by: userId, content_type: 'article', title, body: '', status: 'draft', source: 'manual' },
    });
    const platformContent = await this.prisma.platformContent.create({
      data: { content_id: content.id, platform, title, body: '' },
    });
    const task = await this.prisma.publishTask.create({
      data: {
        tenant_id: tenantId,
        content_id: content.id,
        platform_content_id: platformContent.id,
        created_by: userId,
        publish_type: 'manual',
        scheduled_at: at,
        status: 'manual_pending',
        ...(accountId ? { platform_account_id: accountId } : {}),
      },
    });
    try {
      await (this.prisma as any).activityLog.create({
        data: { tenant_id: tenantId, user_id: userId, action: 'publish.placeholder', resource_type: 'publish_task', resource_id: task.id, details: { title, platform } },
      });
    } catch { /* 审计写失败不阻断占位 */ }
    return { id: task.id, title, platform, scheduledAt: at.toISOString() };
  }
}
