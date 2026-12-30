import { createHmac } from 'node:crypto';
import { Process, Processor } from '@nestjs/bull';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job } from 'bull';
import { Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { PublishJobData } from '../../queue/publish-queue.service';
import { aiTextLabel, buildAiMediaMetadata, labelAiGeneratedText } from '../../common/ai-content-label';
import { evaluateDomesticContent } from '../../common/domestic-content-compliance';
import { domesticExplicitLabelBlock } from '../ai/compliance/rules/domestic-explicit-label';
import { AdapterRegistry } from './adapters/adapter.registry';

interface DispatchResult { state?: string; remotePostId?: string; remotePostUrl?: string; failureReason?: string }

/** 已经有结论（或已交给分发器）的任务：队列重投递时不能再发一次。 */
const TERMINAL_STATUSES = ['cancelled', 'published', 'submitted_unconfirmed'];

class DispatchRefused extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

@Injectable()
@Processor('publish-queue')
export class PublishProcessor {
  private readonly logger = new Logger(PublishProcessor.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Optional() private readonly adapters?: AdapterRegistry,
  ) {}

  /** 国际版保持英文原文；国内版一律中文（失败原因会展示给用户）。 */
  private text(en: string, zh: string): string {
    return this.config.get<string>('MARKET_REGION') === 'global' ? en : zh;
  }

  @Process()
  async dispatch(job: Job<PublishJobData>) {
    const webhookUrl = this.config.get<string>('PUBLISH_DISPATCH_WEBHOOK_URL', '');
    const webhookSecret = this.config.get<string>('PUBLISH_DISPATCH_WEBHOOK_SECRET', '');
    const officialFirst = this.config.get<string>('MARKET_REGION') !== 'global' && Boolean(this.adapters);
    if (!officialFirst) {
      if (!webhookUrl || !webhookSecret) throw new Error(this.text('Production publishing dispatcher is not configured', '发布分发通道未配置，任务无法发出'));
      if (webhookSecret.length < 32) throw new Error(this.text('Publishing dispatcher secret must contain at least 32 characters', '发布分发通道的签名密钥至少需要 32 个字符'));
      if (new URL(webhookUrl).protocol !== 'https:') throw new Error(this.text('Publishing dispatcher must use HTTPS', '发布分发通道必须使用 HTTPS'));
    }
    const task = await this.prisma.publishTask.findFirst({
      where: { id: job.data.taskId },
      include: { content: true, platform_content: true, platform_account: { select: { id: true, platform: true, account_name: true, account_nickname: true, platform_account_id: true } } },
    });
    if (!task || !task.platform_account) throw new Error(this.text('Publish task or platform account not found', '发布任务或平台账号不存在'));

    // 用户取消、或已经发出过：队列里的作业仍会被执行 / 重投递，必须在这里挡住。
    if (TERMINAL_STATUSES.includes(task.status)) {
      this.logger.warn(`Task ${task.id} is ${task.status}; dispatch skipped`);
      return null;
    }

    const content = task.content as any;
    const isAi = content?.source === 'ai';
    const storedBody = typeof task.platform_content?.body === 'string' && task.platform_content.body.trim() ? task.platform_content.body : '';
    const sourceBody = storedBody || content?.body;
    const outgoingBody = isAi && sourceBody ? labelAiGeneratedText(sourceBody) : sourceBody;
    try {
      this.assertDispatchable(content);
      if (this.config.get<string>('MARKET_REGION') !== 'global') {
        const labelBlock = domesticExplicitLabelBlock(outgoingBody, Boolean(isAi));
        if (labelBlock) throw new DispatchRefused(labelBlock.message, labelBlock.code);
      }
    } catch (error) {
      const refused = error as DispatchRefused;
      await this.prisma.publishTask.update({
        where: { id: task.id },
        data: { status: 'failed', error_code: refused.code, error_message: refused.message.slice(0, 500), completed_at: new Date() },
      });
      throw refused;
    }

    // 有条件地抢占：判断状态与写入之间用户可能刚点了取消。
    const claimed = await this.prisma.publishTask.updateMany({
      where: { id: task.id, status: { notIn: TERMINAL_STATUSES } },
      data: { status: 'processing', started_at: new Date(), error_message: null },
    });
    if (claimed.count === 0) {
      this.logger.warn(`Task ${task.id} changed state before dispatch; skipped`);
      return null;
    }

    if (officialFirst && task.platform_account) {
      try {
        const adapter = this.adapters!.get(task.platform_account.platform);
        if (adapter.isLive) {
          const mediaUrls = Array.isArray(content?.media_urls) ? (content.media_urls as unknown[]).map(String) : [];
          const created = await adapter.createPost({
            platform: task.platform_account.platform,
            contentId: content.id,
            title: content.title,
            body: outgoingBody,
            bodyHtml: content.body_html,
            hashtags: Array.isArray(content.tags) ? content.tags.map(String) : [],
            coverUrl: content.cover_url,
            mediaUrls,
            extra: {
              accountId: task.platform_account.id,
              scheduledAt: task.scheduled_at?.toISOString(),
              tid: Number(this.config.get('BILIBILI_DEFAULT_TID') || 21),
            },
          });
          if (!created.ok || !created.data?.externalId) {
            throw new Error(created.humanMessage || this.text('Official publish failed', '官方发布没有成功，请稍后重试'));
          }
          const queried = adapter.queryStatus ? await adapter.queryStatus(task.platform_account.id, created.data.externalId) : null;
          const published = queried?.ok && queried.data?.status === 'published';
          return this.prisma.publishTask.update({
            where: { id: task.id },
            data: {
              status: published ? 'published' : 'submitted_unconfirmed',
              platform_post_id: created.data.externalId,
              completed_at: published ? new Date() : null,
            },
          });
        }
      } catch (error) {
        if (!(error instanceof Error) || !/Adapter not found/.test(error.message)) {
          const reason = error instanceof Error ? error.message : this.text('Official publish failed', '官方发布没有成功，请稍后重试');
          await this.prisma.publishTask.update({ where: { id: task.id }, data: { status: 'failed', error_code: 'OFFICIAL_PUBLISH_FAILED', error_message: reason.slice(0, 500), completed_at: new Date() } });
          throw error;
        }
      }
    }

    if (!webhookUrl || !webhookSecret) throw new Error(this.text('Production publishing dispatcher is not configured', '发布分发通道未配置，任务无法发出'));
    if (webhookSecret.length < 32) throw new Error(this.text('Publishing dispatcher secret must contain at least 32 characters', '发布分发通道的签名密钥至少需要 32 个字符'));
    if (new URL(webhookUrl).protocol !== 'https:') throw new Error(this.text('Publishing dispatcher must use HTTPS', '发布分发通道必须使用 HTTPS'));

    const payload = JSON.stringify({
      schemaVersion: 1, idempotencyKey: `contentflow:${task.id}`, taskId: task.id,
      tenantId: task.tenant_id, marketRegion: this.config.get<string>('MARKET_REGION'),
      scheduledAt: task.scheduled_at?.toISOString(), account: task.platform_account,
      content: {
        id: content.id, title: content.title,
        // AI 生成内容：显式标识随正文一起发出，不能在分发这一步丢掉（幂等，不重复叠加）。
        body: outgoingBody,
        bodyHtml: isAi && content.body_html && !String(content.body_html).includes(aiTextLabel())
          ? `<p>${aiTextLabel()}</p>${content.body_html}` : content.body_html,
        coverUrl: content.cover_url, mediaUrls: content.media_urls, tags: content.tags,
        // 隐式标识：机器可读的 AI 生成元数据，分发器必须原样写入目标平台的 AI 生成声明字段。
        aiGenerated: isAi,
        ...(isAi ? { aiLabel: aiTextLabel(), aiMetadata: buildAiMediaMetadata({ mediaType: 'text', model: content.ai_model ?? undefined, contentId: content.id }) } : {}),
      },
    });
    const timestamp = Date.now().toString();
    const signature = createHmac('sha256', webhookSecret).update(`${timestamp}.${payload}`).digest('hex');
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `contentflow:${task.id}`, 'X-ContentFlow-Timestamp': timestamp, 'X-ContentFlow-Signature': `sha256=${signature}` },
        body: payload,
        signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json().catch(() => ({})) as DispatchResult;
      if (!response.ok) throw new Error(this.dispatcherFailure(result, response.status));
      const state = String(result.state || 'SUBMITTED').toUpperCase();
      const published = new Set(['PUBLISHED', 'POSTED', 'COMPLETED']).has(state);
      if (published && !result.remotePostId) throw new Error(this.text('Dispatcher claimed publication without a remote post ID', '分发通道声称已发布，但没有返回平台上的内容编号，无法确认发布结果'));
      return this.prisma.publishTask.update({
        where: { id: task.id },
        data: { status: published ? 'published' : 'submitted_unconfirmed', platform_post_id: result.remotePostId ?? null, platform_post_url: result.remotePostUrl ?? null, completed_at: published ? new Date() : null, error_details: { remote_state: state } },
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : this.text('Publishing dispatcher failed', '发布分发通道调用失败');
      this.logger.error(`Task ${task.id} dispatch failed: ${reason}`);
      await this.prisma.publishTask.update({ where: { id: task.id }, data: { status: 'failed', error_code: 'DISPATCH_FAILED', error_message: reason.slice(0, 500), completed_at: new Date() } });
      throw error;
    }
  }

  /** 发出前的最后一道检查：内容还在、（国内版）仍能通过六道闸。 */
  private assertDispatchable(content: any): void {
    if (!content || content.status === 'deleted') {
      throw new DispatchRefused(this.text('The content was deleted before publishing', '内容已被删除，未发出'), 'CONTENT_DELETED');
    }
    if (this.config.get<string>('MARKET_REGION') !== 'global') {
      const compliance = evaluateDomesticContent([content.title, content.body, content.body_html].filter(Boolean).join('\n'));
      if (!compliance.passed) {
        const terms = compliance.hits.flatMap((hit) => hit.matchedTerms).slice(0, 5).join('、');
        throw new DispatchRefused(`内容未通过发布前六道闸合规检查（命中：${terms}），未发出，请修改后重新提交`, 'CONTENT_COMPLIANCE_BLOCKED');
      }
    }
  }

  private dispatcherFailure(result: DispatchResult, status: number): string {
    if (this.config.get<string>('MARKET_REGION') === 'global') return result.failureReason || `Dispatcher HTTP ${status}`;
    // 国内版：分发器给的原因只有本身是中文才原样展示，否则用通用中文说明，不露出状态码原文。
    const reason = typeof result.failureReason === 'string' ? result.failureReason : '';
    return /[一-鿿]/.test(reason) ? reason : `发布分发通道返回失败（状态码 ${status}），稍后会自动重试`;
  }
}
