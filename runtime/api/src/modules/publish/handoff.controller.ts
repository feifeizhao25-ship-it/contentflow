import { BadRequestException, Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PublishService } from './publish.service';
import { handoffSecret, readHandoff, signHandoff, HANDOFF_TTL_MS } from './handoff-token';
import { sanitizeHashtags } from '../ai/hashtags';
import { appendSignedMediaQuery } from '../../common/media-access';

function signedMedia(url: string | null | undefined, tenantId: string): string | null {
  const value = String(url ?? '').trim();
  if (!value) return null;
  if (/^https:\/\//i.test(value) || value.startsWith('data:') || value.startsWith('/api/v1/ai/media/') || value.startsWith('/api/v1/video/media/') || value.startsWith('/api/v1/materials/file/')) {
    return appendSignedMediaQuery(value, tenantId);
  }
  return null;
}

function mediaAsset(url: string | null, filename: string, mimeType: string) {
  if (!url) return null;
  return { url, filename, mimeType };
}

function packFromKit(kit: {
  platform?: string;
  title: string;
  body: string;
  coverUrl: string | null;
  coverImageUrl?: string | null;
  images?: Array<{ url?: string | null }>;
  aiGenerated: boolean;
  aiLabel: string | null;
  platformName: string;
  videos?: Array<{ id: string; durationSeconds: number; aspectRatio: string; posterUrl: string | null; videoUrl: string | null; aiGeneratedLabel: string; status: string }>;
}, tenantId: string) {
  const hashtags = sanitizeHashtags(kit.body.match(/#[^\s#]{1,30}/g) ?? []);
  const videos = (kit.videos ?? [])
    .filter((item) => item.videoUrl && /^(https:|data:video\/|\/api\/v1\/video\/media\/)/i.test(item.videoUrl))
    .map((item) => ({ ...item, videoUrl: signedMedia(item.videoUrl, tenantId), posterUrl: signedMedia(item.posterUrl, tenantId) }));
  const coverUrl = signedMedia(kit.coverImageUrl || kit.coverUrl, tenantId);
  const images = (kit.images ?? [])
    .map((item, index) => mediaAsset(signedMedia(item.url, tenantId), `配图-${index + 1}.png`, 'image/png'))
    .filter((item): item is { url: string; filename: string; mimeType: string } => Boolean(item));
  const firstVideo = videos.find((item) => item.videoUrl);
  return {
    platform: kit.platform || '',
    platformName: kit.platformName,
    title: kit.title,
    body: kit.body,
    hashtags,
    coverUrl,
    cover: mediaAsset(coverUrl, '封面.png', 'image/png'),
    images,
    video: firstVideo?.videoUrl ? mediaAsset(firstVideo.videoUrl, '视频.mp4', 'video/mp4') : null,
    aiLabel: kit.aiGenerated ? (kit.aiLabel || '【本内容由 AI 生成】') : null,
    videos,
  };
}

@ApiTags('publish')
@Controller('publish')
export class PublishHandoffController {
  constructor(private readonly publishService: PublishService) {}

  @Post('tasks/:id/handoff')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '生成 15 分钟只读交接链接' })
  async create(@Param('id') id: string, @Request() req: any) {
    const secret = handoffSecret();
    if (!secret) return { available: false, notice: '待配置' };
    const kit = await this.publishService.getManualKit(id, req.user.tenantId);
    return {
      available: true,
      token: signHandoff({ taskId: id, tenantId: req.user.tenantId }, secret),
      expiresInSeconds: HANDOFF_TTL_MS / 1000,
      pack: packFromKit(kit, req.user.tenantId),
    };
  }

  @Get('handoff/:token')
  @ApiOperation({ summary: '免登录打开交接包（过期或无效时只返回提示）' })
  async open(@Param('token') token: string) {
    const secret = handoffSecret();
    const read = readHandoff(token, secret);
    if ('error' in read) {
      throw new BadRequestException(read.error === 'expired' ? '链接已失效，请回到电脑上重新打开发布材料' : '链接无效');
    }
    const kit = await this.publishService.getManualKit(read.taskId, read.tenantId);
    return { pack: packFromKit(kit, read.tenantId) };
  }
}
