import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { platformLabelZh } from '../../common/platform-label';
import {
  INBOX_AUTO_SEND_REFUSAL,
  INBOX_INTENT_LABEL,
  INBOX_KIND_LABEL,
  INBOX_STATUS_LABEL,
  isInboxIntent,
  isInboxStatus,
  normalizeInboxPlatform,
  type InboxIntent,
  type InboxKind,
  type InboxStatus,
} from './inbox.constants';
import { parseInboxCsv, parseInboxJson, type InboxImportItem } from './inbox-import';
import { buildInboxReplyDraft } from './inbox-reply';
import { inboxCsvTemplate } from './inbox-import';

export interface InboxListQuery {
  platform?: string;
  kind?: string;
  status?: string;
  intent?: string;
  page?: string | number;
  pageSize?: string | number;
}

@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService) {}

  csvTemplate() {
    return {
      filename: '互动收件箱模板.csv',
      body: `\uFEFF${inboxCsvTemplate()}`,
      notice: '示例行需要删除后再导入。只导入你从平台后台或助手里拿到的真实评论和私信。',
    };
  }

  async list(tenantId: string, query: InboxListQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const where: Record<string, unknown> = { tenant_id: tenantId };
    if (query.platform) {
      const platform = normalizeInboxPlatform(query.platform);
      if (!platform) throw new BadRequestException('平台筛选无效');
      where.platform = platform;
    }
    if (query.kind) {
      if (query.kind !== 'comment' && query.kind !== 'dm' && query.kind !== '评论' && query.kind !== '私信') {
        throw new BadRequestException('类型只能是评论或私信');
      }
      where.kind = query.kind === '评论' || query.kind === 'comment' ? 'comment' : 'dm';
    }
    if (query.status) {
      if (!isInboxStatus(query.status)) throw new BadRequestException('状态筛选无效');
      where.status = query.status;
    }
    if (query.intent) {
      if (!isInboxIntent(query.intent)) throw new BadRequestException('意向筛选无效');
      where.intent = query.intent;
    }

    const table = (this.prisma as any).interactionMessage;
    const [total, rows] = await Promise.all([
      table.count({ where }),
      table.findMany({
        where,
        orderBy: { occurred_at: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    const unread = await table.count({ where: { tenant_id: tenantId, status: 'unread' } });
    const pending = await table.count({ where: { tenant_id: tenantId, status: 'pending_reply' } });
    const highIntent = await table.count({ where: { tenant_id: tenantId, intent: 'high_intent', status: { not: 'archived' } } });
    return {
      available: total > 0 || unread > 0,
      emptyNotice: total === 0
        ? '还没有导入任何评论或私信。请上传表格，或由浏览器助手、桌面矩阵助手同步你主动采集的互动。这里不会展示示例评论。'
        : '',
      notice: '列表只包含本工作区已导入或助手上报的真实互动。回复草稿不会自动发出。',
      page,
      pageSize,
      total,
      unread,
      pending,
      highIntent,
      items: (rows ?? []).map((row: any) => this.present(row)),
    };
  }

  async importPayload(tenantId: string, userId: string | undefined, body: { csv?: string; items?: unknown; source?: string }) {
    const parsed = body?.csv != null && String(body.csv).trim()
      ? parseInboxCsv(body.csv)
      : parseInboxJson(body?.items ?? body);
    if (!parsed.items.length && parsed.failed.length) {
      throw new BadRequestException(parsed.failed[0].reason);
    }
    return this.persistItems(tenantId, userId, parsed.items, parsed.failed, body?.source === 'desktop' || body?.source === 'browser' ? body.source : 'import');
  }

  async syncFromHelper(tenantId: string, userId: string | undefined, body: { source?: string; items?: unknown }) {
    const source = body?.source === 'desktop' ? 'desktop' : body?.source === 'browser' ? 'browser' : null;
    if (!source) throw new BadRequestException('同步来源只能是浏览器助手或桌面矩阵助手');
    const parsed = parseInboxJson(body?.items ?? []);
    if (!parsed.items.length && parsed.failed.length) {
      throw new BadRequestException(parsed.failed[0].reason);
    }
    return this.persistItems(tenantId, userId, parsed.items, parsed.failed, source);
  }

  async markRead(tenantId: string, id: string) {
    const row = await this.requireMessage(tenantId, id);
    const nextStatus = row.status === 'unread' ? 'pending_reply' : row.status;
    const updated = await (this.prisma as any).interactionMessage.update({
      where: { id: row.id },
      data: { status: nextStatus, read_at: row.read_at ?? new Date() },
    });
    return this.present(updated);
  }

  async markIntent(tenantId: string, id: string, intentRaw: unknown) {
    if (!isInboxIntent(intentRaw)) throw new BadRequestException('意向只能是高意向咨询、普通互动、负面预警或垃圾广告');
    const row = await this.requireMessage(tenantId, id);
    const intent = intentRaw as InboxIntent;
    const updated = await (this.prisma as any).interactionMessage.update({
      where: { id: row.id },
      data: {
        intent,
        high_intent_at: intent === 'high_intent' ? (row.high_intent_at ?? new Date()) : row.high_intent_at,
        status: row.status === 'unread' ? 'pending_reply' : row.status,
        read_at: row.read_at ?? new Date(),
      },
    });
    return this.present(updated);
  }

  async archive(tenantId: string, id: string) {
    const row = await this.requireMessage(tenantId, id);
    const updated = await (this.prisma as any).interactionMessage.update({
      where: { id: row.id },
      data: { status: 'archived', read_at: row.read_at ?? new Date() },
    });
    return this.present(updated);
  }

  async replyDraft(tenantId: string, userId: string | undefined, id: string, body?: { useAi?: boolean; aiDraft?: string }) {
    const row = await this.requireMessage(tenantId, id);
    // 可选人工智能建议只接受调用方显式传入的文本，服务本身不发起付费模型请求。
    const aiDraft = body?.useAi ? String(body.aiDraft ?? '').trim() : '';
    const draft = buildInboxReplyDraft({
      intent: row.intent,
      kind: row.kind,
      aiDraft: aiDraft || null,
    });
    const saved = await (this.prisma as any).interactionReply.create({
      data: {
        tenant_id: tenantId,
        message_id: row.id,
        created_by: userId || null,
        draft: draft.draft,
        source: draft.source,
        compliance_level: draft.complianceLevel,
        compliance_hits: draft.complianceHits,
        confirmed: false,
      },
    });
    if (row.status === 'unread') {
      await (this.prisma as any).interactionMessage.update({
        where: { id: row.id },
        data: { status: 'pending_reply', read_at: row.read_at ?? new Date() },
      });
    }
    return {
      id: saved.id,
      messageId: row.id,
      ...draft,
      sendBlocked: true,
      sendNotice: INBOX_AUTO_SEND_REFUSAL,
    };
  }

  async markCopied(tenantId: string, id: string) {
    const row = await this.requireMessage(tenantId, id);
    const latest = await (this.prisma as any).interactionReply.findFirst({
      where: { tenant_id: tenantId, message_id: row.id },
      orderBy: { created_at: 'desc' },
    });
    if (latest) {
      await (this.prisma as any).interactionReply.update({
        where: { id: latest.id },
        data: { copied_at: new Date() },
      });
    }
    return { copied: true, notice: '草稿已复制。请到对应平台人工粘贴并确认后再发出，然后回到这里标记已回复。' };
  }

  async markReplied(tenantId: string, userId: string | undefined, id: string) {
    const row = await this.requireMessage(tenantId, id);
    const updated = await (this.prisma as any).interactionMessage.update({
      where: { id: row.id },
      data: { status: 'replied', replied_at: new Date(), read_at: row.read_at ?? new Date() },
    });
    const latest = await (this.prisma as any).interactionReply.findFirst({
      where: { tenant_id: tenantId, message_id: row.id },
      orderBy: { created_at: 'desc' },
    });
    if (latest) {
      await (this.prisma as any).interactionReply.update({
        where: { id: latest.id },
        data: { confirmed: true },
      });
    }
    void userId;
    return this.present(updated);
  }

  refuseAutoSend() {
    throw new BadRequestException(INBOX_AUTO_SEND_REFUSAL);
  }

  private async persistItems(
    tenantId: string,
    userId: string | undefined,
    items: InboxImportItem[],
    failed: Array<{ line: number; reason: string }>,
    source: string,
  ) {
    let imported = 0;
    let duplicated = 0;
    for (const item of items) {
      try {
        await (this.prisma as any).interactionMessage.create({
          data: {
            tenant_id: tenantId,
            imported_by: userId || null,
            platform: item.platform,
            kind: item.kind,
            status: 'unread',
            intent: item.intent,
            author_name: item.authorName,
            body: item.body,
            source_url: item.sourceUrl,
            external_id: item.externalId,
            occurred_at: item.occurredAt,
            high_intent_at: item.intent === 'high_intent' ? new Date() : null,
            dedupe_key: item.dedupeKey,
          },
        });
        imported += 1;
      } catch (error: any) {
        if (String(error?.code) === 'P2002') duplicated += 1;
        else failed.push({ line: imported + duplicated + failed.length + 1, reason: '这一条没有写入成功' });
      }
    }
    const sourceLabel = source === 'desktop' ? '桌面矩阵助手' : source === 'browser' ? '浏览器助手' : '表格或列表';
    return {
      imported,
      duplicated,
      failed,
      notice: imported
        ? `已从${sourceLabel}写入 ${imported} 条真实互动${duplicated ? `，跳过 ${duplicated} 条重复记录` : ''}。`
        : duplicated
          ? `没有新增互动，${duplicated} 条与已有记录重复。`
          : '没有导入任何互动。',
    };
  }

  private async requireMessage(tenantId: string, id: string) {
    const row = await (this.prisma as any).interactionMessage.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('这条互动不存在或不属于当前工作区');
    return row;
  }

  private present(row: any) {
    const status = (row.status || 'unread') as InboxStatus;
    const intent = (row.intent || 'normal') as InboxIntent;
    const kind = (row.kind || 'comment') as InboxKind;
    return {
      id: row.id,
      platform: row.platform,
      platformName: platformLabelZh(row.platform),
      kind,
      kindLabel: INBOX_KIND_LABEL[kind] || '互动',
      status,
      statusLabel: INBOX_STATUS_LABEL[status] || '未读',
      intent,
      intentLabel: INBOX_INTENT_LABEL[intent] || '普通互动',
      authorName: row.author_name || '未署名用户',
      body: row.body,
      sourceUrl: row.source_url,
      occurredAt: row.occurred_at,
      readAt: row.read_at,
      repliedAt: row.replied_at,
    };
  }
}
