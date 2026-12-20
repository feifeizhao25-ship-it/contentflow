import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MaterialsService } from './materials.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { readLocalMaterial } from './material-store';

@ApiTags('materials')
@Controller('materials')
export class MaterialsController {
  constructor(private readonly materialsService: MaterialsService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取素材列表' })
  async getList(@Request() req: any, @Query('type') type?: string) {
    return this.materialsService.getList(req.user.tenantId, type);
  }

  @Get('file/:file')
  @ApiOperation({ summary: '读取本地落盘的素材文件' })
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=86400')
  async getFile(@Param('file') file: string, @Res() res: any) {
    const media = await readLocalMaterial(file);
    if (!media) throw new NotFoundException('素材不存在或已经失效');
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Content-Length', String(media.buffer.length));
    res.setHeader('Content-Disposition', 'inline');
    res.end(media.buffer);
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: '上传素材' })
  async upload(
    @Request() req: any,
    @Body() body: { name?: string; mimeType?: string; contentBase64?: string; size?: number },
  ) {
    let buffer: Buffer | undefined;
    if (typeof body?.contentBase64 === 'string' && body.contentBase64.trim()) {
      try {
        buffer = Buffer.from(body.contentBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
      } catch {
        throw new BadRequestException('文件内容无法读取，请重新选择后再上传');
      }
    }
    return this.materialsService.upload(req.user.tenantId, req.user.sub, {
      buffer,
      name: body?.name,
      mimeType: body?.mimeType,
    });
  }
}
