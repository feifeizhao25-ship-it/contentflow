import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { materialsFromContents } from '../ai/platform-images';
import { deleteLocalMaterialFile, inspectMaterialBuffer, localMaterialFileName, storeMaterialFile } from './material-store';
import { needsPersist, persistGeneratedVideo, safeMediaHost } from '../video/video-persist';

@Injectable()
export class MaterialsService {
  private readonly logger = new Logger(MaterialsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** 本地素材文件是否属于当前工作区：本租户素材或本租户内容封面引用了该文件。 */
  async fileAccess(tenantId: string, file: string): Promise<'ok' | 'forbidden' | 'missing'> {
    const needle = `/materials/file/${file}`;
    const ownedMaterial = await this.prisma.material.findFirst({
      where: { tenant_id: tenantId, file_url: { contains: needle } },
      select: { id: true },
    });
    if (ownedMaterial) return 'ok';
    const ownedContent = await this.prisma.content?.findFirst?.({
      where: { tenant_id: tenantId, cover_url: { contains: needle } },
      select: { id: true },
    });
    if (ownedContent) return 'ok';
    const otherMaterial = await this.prisma.material.findFirst({
      where: { file_url: { contains: needle } },
      select: { id: true },
    });
    if (otherMaterial) return 'forbidden';
    const otherContent = await this.prisma.content?.findFirst?.({
      where: { cover_url: { contains: needle } },
      select: { id: true },
    });
    if (otherContent) return 'forbidden';
    return 'missing';
  }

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

  async getOne(tenantId: string, id: string) {
    const row = await this.prisma.material.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('素材不存在或已经删除');
    return row;
  }

  async remove(tenantId: string, id: string) {
    const row = await this.prisma.material.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('素材不存在或已经删除');
    await this.prisma.material.delete({ where: { id: row.id } });
    const file = localMaterialFileName(String(row.file_url ?? ''));
    if (file) {
      const stillUsed = await this.prisma.material.findFirst({
        where: { file_url: { contains: `/materials/file/${file}` } },
        select: { id: true },
      });
      if (!stillUsed) await deleteLocalMaterialFile(file);
    }
    return { deleted: true, id: row.id };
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
