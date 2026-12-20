import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { VideoService } from './video.service';
import { buildStoryboardShots, type StoryboardShot } from './storyboard';

@Injectable()
export class StoryboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly video: VideoService,
  ) {}

  async create(tenantId: string, userId: string, input: { topic?: string; body?: string; platform?: string; contentId?: string }) {
    const topic = String(input.topic ?? '').trim();
    if (!topic) throw new BadRequestException('请填写分镜主题');
    const shots = buildStoryboardShots(topic, input.body);
    const row = await this.prisma.videoStoryboard.create({
      data: {
        tenant_id: tenantId,
        user_id: userId,
        title: topic.slice(0, 80),
        platform: input.platform ? String(input.platform).slice(0, 20) : null,
        shots: shots as never,
      },
    });
    return this.present(row);
  }

  async list(tenantId: string) {
    const rows = await this.prisma.videoStoryboard.findMany({
      where: { tenant_id: tenantId },
      orderBy: { created_at: 'desc' },
      take: 30,
    });
    return { items: rows.map((row) => this.present(row)), empty: rows.length === 0 };
  }

  async get(tenantId: string, id: string) {
    const row = await this.prisma.videoStoryboard.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('没有这条分镜');
    return this.present(row);
  }

  async generateShot(tenantId: string, userId: string, id: string, indexRaw: unknown, confirmFee: unknown) {
    const row = await this.prisma.videoStoryboard.findFirst({ where: { id, tenant_id: tenantId } });
    if (!row) throw new NotFoundException('没有这条分镜');
    const index = Number(indexRaw);
    const shots = (Array.isArray(row.shots) ? row.shots : []) as unknown as StoryboardShot[];
    const shot = shots.find((item) => item.index === index);
    if (!shot) throw new BadRequestException('没有这个镜头号');
    const job = await this.video.generate(tenantId, userId, {
      prompt: `${shot.visual}。口播：${shot.voiceover}`,
      durationSeconds: shot.durationSeconds,
      platform: row.platform || undefined,
      confirmFee,
    });
    shot.jobId = job.id;
    shot.videoUrl = job.videoUrl;
    shot.status = job.status === 'completed' ? '已生成' : '生成中';
    const saved = await this.prisma.videoStoryboard.update({
      where: { id: row.id },
      data: { shots: shots as never },
    });
    return { storyboard: this.present(saved), job };
  }

  async generateAll(tenantId: string, userId: string, id: string, confirmFee: unknown) {
    const board = await this.get(tenantId, id);
    const jobs = [];
    for (const shot of board.shots) {
      const result = await this.generateShot(tenantId, userId, id, shot.index, confirmFee);
      jobs.push(result.job);
    }
    return { storyboard: await this.get(tenantId, id), jobs };
  }

  async exportPack(tenantId: string, id: string) {
    const board = await this.get(tenantId, id);
    return {
      标题: board.title,
      平台: board.platform || '未指定',
      分镜: board.shots,
      说明: '导出内容只包含已保存的分镜脚本和已生成素材地址，没有生成的镜头不会补假视频。',
    };
  }

  private present(row: { id: string; title: string; platform: string | null; shots: unknown; created_at: Date }) {
    return {
      id: row.id,
      title: row.title,
      platform: row.platform,
      shots: (Array.isArray(row.shots) ? row.shots : []) as StoryboardShot[],
      createdAt: row.created_at,
    };
  }
}
