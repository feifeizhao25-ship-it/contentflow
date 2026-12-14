import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, Body, Controller, Get, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';
import { ContentCollabService } from './content-collab.service';

const TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@ApiTags('contents')
@Controller('review-shares')
export class ReviewShareController {
  constructor(private readonly prisma: PrismaService, private readonly collab: ContentCollabService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '生成可撤销的外部审阅链接' })
  async create(@Request() req: any, @Body() body: { contentId?: string }) {
    const contentId = String(body?.contentId ?? '');
    const content = await this.prisma.content.findFirst({ where: { id: contentId, tenant_id: req.user.tenantId }, select: { id: true, title: true, body: true } });
    if (!content) throw new BadRequestException('内容不存在');
    const token = randomBytes(24).toString('base64url');
    const row = await this.prisma.reviewShare.create({
      data: {
        tenant_id: req.user.tenantId,
        content_id: content.id,
        token_hash: hashToken(token),
        expires_at: new Date(Date.now() + TTL_MS),
        created_by: req.user.sub,
      },
    });
    return { id: row.id, token, expiresInHours: 24 };
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '列出可撤销的外部审阅链接。令牌只在创建时返回' })
  async list(@Request() req: any, @Query('contentId') contentId?: string) {
    const rows = await this.prisma.reviewShare.findMany({
      where: { tenant_id: req.user.tenantId, ...(contentId ? { content_id: String(contentId) } : {}) },
      orderBy: { created_at: 'desc' },
      take: 20,
    });
    return {
      shares: rows.map((row) => ({
        id: row.id,
        contentId: row.content_id,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
        createdAt: row.created_at,
      })),
    };
  }

  @Post(':id/revoke')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '撤销外部审阅链接' })
  async revoke(@Param('id') id: string, @Request() req: any) {
    const row = await this.prisma.reviewShare.findFirst({ where: { id, tenant_id: req.user.tenantId } });
    if (!row) throw new BadRequestException('链接不存在');
    await this.prisma.reviewShare.update({ where: { id }, data: { revoked_at: new Date() } });
    return { revoked: true };
  }

  @Get(':token')
  @ApiOperation({ summary: '免登录只读审阅。过期或已撤销时拒绝' })
  async open(@Param('token') token: string) {
    const row = await this.prisma.reviewShare.findUnique({ where: { token_hash: hashToken(token) } });
    if (!row || row.revoked_at || row.expires_at.getTime() < Date.now()) throw new BadRequestException('审阅链接已失效');
    const content = await this.prisma.content.findFirst({ where: { id: row.content_id, tenant_id: row.tenant_id }, select: { title: true, body: true } });
    const notes = await this.collab.listNotes(row.tenant_id, row.content_id);
    return { title: content?.title ?? '', body: content?.body ?? '', notes };
  }

  @Post(':token/notes')
  @ApiOperation({ summary: '外部审阅意见写回批注' })
  async note(@Param('token') token: string, @Body() body: { note?: string; quote?: string }) {
    const row = await this.prisma.reviewShare.findUnique({ where: { token_hash: hashToken(token) } });
    if (!row || row.revoked_at || row.expires_at.getTime() < Date.now()) throw new BadRequestException('审阅链接已失效');
    return this.collab.addNote(row.tenant_id, row.created_by || row.tenant_id, row.content_id, { note: body?.note, quote: body?.quote });
  }
}
