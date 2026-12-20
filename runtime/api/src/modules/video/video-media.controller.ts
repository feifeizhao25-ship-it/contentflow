import { Controller, ForbiddenException, Get, Head, NotFoundException, Param, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { mediaFileAccess, resolveMediaPrincipal } from '../../common/media-access';
import { loadVideoPersistConfig, VideoFileStore } from './video-persist';
import { sendVideoFile } from './video-range';

/**
 * 持久化后的短视频。必须登录且属于本工作区。
 * 必须支持 Range，否则 iOS AVPlayer / Safari 与 Android ExoPlayer 无法拖动进度。
 * 原生播放器可用短时签名参数 media_exp / media_tid / media_sig。
 */
@ApiTags('video')
@ApiBearerAuth()
@SkipThrottle()
@Controller('video/media')
export class VideoMediaController {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':file')
  @Head(':file')
  @ApiOperation({ summary: '读取本工作区持久化短视频（支持 HTTP Range）' })
  async get(@Param('file') file: string, @Req() req: Request, @Res() res: Response) {
    let principal;
    try {
      principal = await resolveMediaPrincipal(req, file, this.jwt, this.prisma as never);
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('请先登录');
    }
    const access = await mediaFileAccess(this.prisma, principal.tenantId, file, 'video');
    if (access === 'forbidden') throw new ForbiddenException('无权访问该视频');
    if (access !== 'ok') throw new NotFoundException();
    const store = new VideoFileStore(loadVideoPersistConfig(process.env).storeDir);
    const found = await store.stat(file);
    if (!found) throw new NotFoundException();
    sendVideoFile(req, res, found.path, found.bytes, 'video/mp4');
  }
}
