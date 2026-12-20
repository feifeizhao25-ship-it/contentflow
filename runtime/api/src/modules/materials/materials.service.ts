import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { materialsFromContents } from '../ai/platform-images';
import { needsPersist, persistGeneratedVideo, safeMediaHost } from '../video/video-persist';

@Injectable()
export class MaterialsService {
  private readonly logger = new Logger(MaterialsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getList(tenantId: string, type?: string) {
    const where: any = { tenant_id: tenantId };
    if (type) where.material_type = type;
    const rows = await this.prisma.material.findMany({ where, orderBy: { created_at: 'desc' } });
    const persisted = await this.persistEphemeralVideos(tenantId, rows);
    if (type && type !== 'image') return persisted;
    const findContents = (this.prisma as { content?: { findMany?: (args: unknown) => Promise<unknown[]> } }).content?.findMany;
    if (typeof findContents !== 'function') return persisted;
    try {
      const contents = await findContents({
        where: { tenant_id: tenantId, status: { not: 'deleted' } },
        select: { id: true, title: true, created_at: true, ai_params: true, cover_url: true },
        orderBy: { created_at: 'desc' },
        take: 50,
      });
      return [...materialsFromContents(Array.isArray(contents) ? contents as never : []), ...persisted];
    } catch {
      return persisted;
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

  /** 历史素材若仍保存 MiniMax 临时外链，在链接尚未 403 时补做持久化。失败则原样返回。 */
  private async persistEphemeralVideos(tenantId: string, rows: any[]): Promise<any[]> {
    const next = [];
    for (const row of rows) {
      if (row?.material_type !== 'video' || !needsPersist(row.file_url, process.env)) {
        next.push(row);
        continue;
      }
      const previous = String(row.file_url);
      try {
        const persisted = await persistGeneratedVideo(previous, { env: process.env });
        if (!persisted) {
          this.logger.warn(`素材库视频持久化失败 host=${safeMediaHost(previous)}`);
          next.push(row);
          continue;
        }
        await this.prisma.material.update({
          where: { id: row.id },
          data: { file_url: persisted.url, file_size: persisted.bytes, file_format: persisted.mimeType },
        });
        await this.prisma.videoJob?.updateMany?.({
          where: { tenant_id: tenantId, video_url: previous },
          data: { video_url: persisted.url, video_bytes: persisted.bytes, video_mime: persisted.mimeType },
        });
        next.push({ ...row, file_url: persisted.url, file_size: persisted.bytes, file_format: persisted.mimeType });
      } catch {
        this.logger.warn(`素材库视频持久化失败 host=${safeMediaHost(previous)}`);
        next.push(row);
      }
    }
    return next;
  }
}
