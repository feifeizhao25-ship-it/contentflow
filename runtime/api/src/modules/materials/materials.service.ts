import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { materialsFromContents } from '../ai/platform-images';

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

  async upload(tenantId: string, data: any) {
    // Production requires a signed object-storage upload before metadata can
    // be trusted. Creating a database row alone would falsely report success.
    void tenantId;
    void data;
    throw new BadRequestException(
      '暂时不能上传文件。可以先把图片或视频链接写进正文。',
    );
  }
}
