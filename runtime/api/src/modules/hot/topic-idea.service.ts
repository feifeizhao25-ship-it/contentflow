import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

const PRIORITIES = new Set(['low', 'normal', 'high']);

@Injectable()
export class TopicIdeaService {
  constructor(private readonly prisma: PrismaService) {}

  list(tenantId: string) {
    return this.prisma.topicIdea.findMany({ where: { tenant_id: tenantId }, orderBy: { created_at: 'desc' }, take: 100 });
  }

  async create(tenantId: string, userId: string, input: { text?: string; url?: string; summary?: string; tags?: string[]; priority?: string }) {
    const text = String(input.text ?? '').trim().slice(0, 500);
    const url = String(input.url ?? '').trim();
    if (url && !/^https:\/\//i.test(url)) throw new BadRequestException('链接需要以 https:// 开头');
    if (!text && !url) throw new BadRequestException('请粘贴文字或链接');
    const tags = [...new Set((input.tags ?? []).map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 8);
    const priority = PRIORITIES.has(String(input.priority)) ? String(input.priority) : 'normal';
    return this.prisma.topicIdea.create({
      data: {
        tenant_id: tenantId,
        created_by: userId,
        text: text || url,
        url: url || null,
        summary: String(input.summary ?? '').trim().slice(0, 300) || null,
        tags,
        priority,
      },
    });
  }

  async update(tenantId: string, id: string, input: { text?: string; url?: string; summary?: string; tags?: string[]; priority?: string }) {
    const row = await this.prisma.topicIdea.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('选题不存在');
    const text = input.text === undefined ? row.text : String(input.text ?? '').trim().slice(0, 500);
    const url = input.url === undefined ? (row.url ?? '') : String(input.url ?? '').trim();
    if (url && !/^https:\/\//i.test(url)) throw new BadRequestException('链接需要以 https:// 开头');
    if (!text && !url) throw new BadRequestException('请粘贴文字或链接');
    const tags = input.tags === undefined ? row.tags : [...new Set((input.tags ?? []).map((tag) => String(tag).trim()).filter(Boolean))].slice(0, 8);
    const priority = input.priority === undefined ? row.priority : (PRIORITIES.has(String(input.priority)) ? String(input.priority) : row.priority);
    return this.prisma.topicIdea.update({
      where: { id },
      data: {
        text: text || url,
        url: url || null,
        summary: input.summary === undefined ? row.summary : (String(input.summary ?? '').trim().slice(0, 300) || null),
        tags: tags as string[],
        priority,
      },
    });
  }

  async remove(tenantId: string, id: string) {
    const row = await this.prisma.topicIdea.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('选题不存在');
    await this.prisma.topicIdea.delete({ where: { id } });
    return { deleted: true, id };
  }

  async schedule(tenantId: string, id: string, scheduledOn: string) {
    const at = new Date(scheduledOn);
    if (!Number.isFinite(at.getTime())) throw new BadRequestException('请选择日期');
    const row = await this.prisma.topicIdea.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('选题不存在');
    return this.prisma.topicIdea.update({ where: { id }, data: { scheduled_on: at } });
  }
}
