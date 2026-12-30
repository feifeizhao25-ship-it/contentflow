import { Controller, ForbiddenException, Get, Header, NotFoundException, Param, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { mediaFileAccess, resolveMediaPrincipal } from '../media-access';
import { ProvenanceService } from './provenance.service';

/**
 * 生成封面等媒体。必须登录，且只能读本工作区文件。
 * 网页 <img> 走同源 Cookie；移动端带 Authorization，或使用短时签名地址。
 */
@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai/media')
export class MediaController {
  constructor(
    private readonly provenance: ProvenanceService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':file')
  @ApiOperation({ summary: '读取本工作区生成的封面或配图' })
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, max-age=86400')
  @Header('Cross-Origin-Resource-Policy', 'same-origin')
  async get(@Param('file') file: string, @Req() req: Request, @Res() res: any) {
    let principal;
    try {
      principal = await resolveMediaPrincipal(req, file, this.jwt, this.prisma as never);
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException('请先登录');
    }
    const access = await mediaFileAccess(this.prisma, principal.tenantId, file, 'ai');
    if (access === 'forbidden') throw new ForbiddenException('无权访问该素材');
    if (access !== 'ok') throw new NotFoundException();
    const { readPersistedImage } = await import('../object-persist');
    const media = (await readPersistedImage(file)) || (await this.provenance.mediaStore().get(file));
    if (!media) throw new NotFoundException();
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Content-Length', String(media.buffer.length));
    res.setHeader('Content-Disposition', 'inline');
    res.end(media.buffer);
  }
}
