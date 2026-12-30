import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ClipService } from './clip.service';

@ApiTags('video')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('video/clips')
export class ClipController {
  constructor(private readonly clips: ClipService) {}

  @Get('capabilities')
  @ApiOperation({ summary: '智能切片依赖检测：FFmpeg 与国内语音转写密钥' })
  capabilities() {
    return this.clips.capabilities();
  }

  @Get()
  @ApiOperation({ summary: '我的长转短切片任务' })
  list(@Request() req: any) {
    return this.clips.list(req.user.tenantId);
  }

  @Post()
  @ApiOperation({ summary: '上传长视频或选择已保存视频，发起智能切片' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 80 * 1024 * 1024 } }))
  create(
    @Request() req: any,
    @Body() body: { sourceJobId?: string; contentBase64?: string; mimeType?: string; name?: string; cropMode?: string },
    @UploadedFile() file?: { buffer?: Buffer; originalname?: string; mimetype?: string },
  ) {
    return this.clips.create(req.user.tenantId, req.user.sub, {
      ...(body ?? {}),
      fileBuffer: file?.buffer,
      name: body?.name || file?.originalname,
      mimeType: body?.mimeType || file?.mimetype,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: '查询一条切片任务的进度、字幕和高光成片' })
  detail(@Request() req: any, @Param('id') id: string) {
    return this.clips.get(req.user.tenantId, id);
  }

  @Post(':id/drafts')
  @ApiOperation({ summary: '把一条高光成片转入多端差异化发布草稿' })
  drafts(@Request() req: any, @Param('id') id: string, @Body() body: { highlightIndex?: number }) {
    return this.clips.createDrafts(req.user.tenantId, req.user.sub, id, Number(body?.highlightIndex ?? 0));
  }
}
