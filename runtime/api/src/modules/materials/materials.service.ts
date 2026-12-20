import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { materialsFromContents } from '../ai/platform-images';
import { inspectMaterialBuffer, storeMaterialFile } from './material-store';

@Injectable()
export class MaterialsService {
  constructor(private readonly prisma: PrismaService) {}

  async getList(tenantId: string, type?: string) {
    const where: any = { tenant_id: tenantId };
    if (type) where.material_type = type;
    const rows = await this.prisma.material.findMany({ where, orderBy: { created_at: 'desc' } });
    if (type && type !== 'image') return rows;
    const findContents = (this.prisma as { content?: { findMany?: (args: unknown) => Promise<unknown[]> } }).content?.findMany;
    if (typeof findContents !== 'function') return rows;
    try {
      const contents = await findContents({
        where: { tenant_id: tenantId, status: { not: 'deleted' } },
        select: { id: true, title: true, created_at: true, ai_params: true, cover_url: true },
        orderBy: { created_at: 'desc' },
        take: 50,
      });
      return [...materialsFromContents(Array.isArray(contents) ? contents as never : []), ...rows];
    } catch {
      return rows;
    }
  }

  async upload(tenantId: string, userId: string, input: { buffer?: Buffer; name?: string; mimeType?: string }) {
    const buffer = input.buffer;
    if (!buffer || !buffer.length) {
      throw new BadRequestException('没有收到文件内容，请重新选择图片或视频后再上传');
    }
    let inspected: { mimeType: string; kind: 'image' | 'video' };
    try {
      inspected = inspectMaterialBuffer(buffer);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '文件类型或大小不符合要求');
    }
    let stored;
    try {
      stored = await storeMaterialFile(buffer);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : '文件没有保存成功，请稍后重试');
    }
    const name = String(input.name || '').trim().slice(0, 120) || (inspected.kind === 'video' ? '未命名视频' : '未命名图片');
    return this.prisma.material.create({
      data: {
        tenant_id: tenantId,
        created_by: userId,
        material_type: inspected.kind,
        name,
        file_url: stored.url,
        file_size: stored.bytes,
        file_format: stored.mimeType,
        tags: [],
      },
    });
  }
}
