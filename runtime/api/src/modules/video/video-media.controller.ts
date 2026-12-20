import { Controller, Get, Head, NotFoundException, Param, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { loadVideoPersistConfig, VideoFileStore } from './video-persist';
import { sendVideoFile } from './video-range';

/**
 * 持久化后的短视频。公开访问：地址写进 <video> 与移动端播放器，靠 128 位随机文件名保护。
 * 必须支持 Range，否则 iOS AVPlayer / Safari 与 Android ExoPlayer 无法拖动进度。
 */
@ApiTags('video')
@SkipThrottle()
@Controller('video/media')
export class VideoMediaController {
  @Get(':file')
  @Head(':file')
  @ApiOperation({ summary: '持久化短视频（支持 HTTP Range）' })
  async get(@Param('file') file: string, @Req() req: Request, @Res() res: Response) {
    const store = new VideoFileStore(loadVideoPersistConfig(process.env).storeDir);
    const found = await store.stat(file);
    if (!found) throw new NotFoundException();
    sendVideoFile(req, res, found.path, found.bytes, 'video/mp4');
  }
}
