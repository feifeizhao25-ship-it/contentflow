import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { complianceArchivePdf } from './compliance-archive';

@Injectable()
export class ContentCollabService {
  constructor(private readonly prisma: PrismaService) {}

  private async owned(tenantId: string, contentId: string) {
    const content = await this.prisma.content.findFirst({ where: { id: contentId, tenant_id: tenantId } });
    if (!content) throw new NotFoundException('内容不存在');
    return content;
  }

  async listNotes(tenantId: string, contentId: string) {
    await this.owned(tenantId, contentId);
    const rows = await this.prisma.contentAnnotation.findMany({
      where: { content_id: contentId, annotation_type: 'draft_comment' },
      orderBy: { created_at: 'asc' },
      take: 100,
    });
    return rows.map((row) => ({ id: row.id, userId: row.user_id, data: row.annotation_data, createdAt: row.created_at }));
  }

  async addNote(tenantId: string, userId: string, contentId: string, input: { quote?: string; note?: string; mentions?: string[] }) {
    const content = await this.owned(tenantId, contentId);
    if (content.status === 'published') throw new ForbiddenException('已发布内容的批注只读');
    const note = String(input.note ?? '').trim().slice(0, 500);
    const quote = String(input.quote ?? '').trim().slice(0, 200);
    if (!note) throw new BadRequestException('请填写批注');
    const members = await this.prisma.user.findMany({ where: { tenant_id: tenantId, status: 'active' }, select: { id: true } });
    const memberIds = new Set(members.map((member) => member.id));
    const mentions = [...new Set((input.mentions ?? []).filter((id) => memberIds.has(id) && id !== userId))].slice(0, 8);
    const created = await this.prisma.contentAnnotation.create({
      data: {
        user_id: userId,
        content_id: contentId,
        annotation_type: 'draft_comment',
        annotation_data: { quote, note, mentions },
      },
    });
    for (const mentioned of mentions) {
      await this.prisma.userNotification.create({
        data: {
          user_id: mentioned,
          notification_type: 'mention',
          title: '有人在批注里提到了你',
          content: note,
          metadata: { contentId },
        },
      });
    }
    if (content.created_by && content.created_by !== userId) {
      await this.prisma.userNotification.create({
        data: {
          user_id: content.created_by,
          notification_type: 'comment',
          title: '有一条新的批注',
          content: note,
          metadata: { contentId },
        },
      });
    }
    try {
      await this.prisma.activityLog.create({
        data: { tenant_id: tenantId, user_id: userId, action: 'content.annotation', resource_type: 'content', resource_id: contentId, details: { quote } },
      });
    } catch { /* 活动日志失败不阻断批注 */ }
    return { id: created.id, quote, note, mentions };
  }

  async archive(tenantId: string, userId: string, contentId: string) {
    const content = await this.owned(tenantId, contentId);
    const logs = await this.prisma.reviewLog.findMany({ where: { content_id: contentId }, orderBy: { created_at: 'asc' }, take: 30 });
    const pdf = await complianceArchivePdf({
      title: content.title ?? '',
      body: content.body ?? '',
      aiModel: content.ai_model,
      createdAt: content.created_at,
      reviewLines: logs.map((log) => `${log.created_at.toISOString()} ${log.action}`),
    });
    try {
      await this.prisma.activityLog.create({
        data: { tenant_id: tenantId, user_id: userId, action: 'content.archive_export', resource_type: 'content', resource_id: contentId, details: {} },
      });
    } catch { /* 导出记录失败不影响文件 */ }
    return pdf;
  }
}
