import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards, Request, ForbiddenException, Optional, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ContentService } from './content.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AppendContentAssetsDto, BatchDeleteContentDto, CreateContentDto, ReviewContentDto, SelfConfirmContentDto, UpdateContentDto } from './dto/content.dto';
import { REVIEWER_ROLES } from './content.service';
import { ContentCollabService } from './content-collab.service';
import { draftFromImport } from './content-import';

@ApiTags('contents')
@Controller('contents')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ContentController {
  constructor(private readonly contentService: ContentService, @Optional() private readonly collab?: ContentCollabService) {}

  @Get()
  @ApiOperation({ summary: '获取内容列表' })
  async findAll(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
    @Query('keyword') keyword?: string,
  ) {
    return this.contentService.findAll(req.user.tenantId, { status, page, pageSize, keyword });
  }

  @Get('review-policy')
  @ApiOperation({ summary: '当前用户的审核权限：能否审核、能否自行确认（单人工作区）' })
  async reviewPolicy(@Request() req: any) {
    return this.contentService.reviewPolicy(req.user.tenantId, { sub: req.user.sub, role: req.user.role });
  }

  @Post('import')
  @ApiOperation({ summary: '导入 docx 或 markdown 为草稿，保留标题和图片地址' })
  async importDraft(@Request() req: any, @Body() body: { filename?: string; text?: string; base64?: string }) {
    const draft = draftFromImport(String(body?.filename ?? '导入.md'), { text: body?.text, base64: body?.base64 });
    if ('error' in draft) throw new ForbiddenException(draft.error);
    return this.contentService.create(req.user.tenantId, req.user.sub, { content_type: 'article', title: draft.title, body: draft.body, source: 'manual' });
  }

  @Get(':id/versions')
  @ApiOperation({ summary: '内容版本历史' })
  versions(@Param('id') id: string, @Request() req: any) {
    return this.contentService.listVersions(id, req.user.tenantId);
  }

  @Post(':id/versions/:versionId/rollback')
  @ApiOperation({ summary: '回滚到某个已保存版本' })
  rollback(@Param('id') id: string, @Param('versionId') versionId: string, @Request() req: any) {
    return this.contentService.rollbackVersion(id, req.user.tenantId, req.user.sub, versionId);
  }

  @Get(':id/notes')
  @ApiOperation({ summary: '草稿批注（仅本工作区成员，经登录态隔离）' })
  notes(@Param('id') id: string, @Request() req: any) {
    return this.collab!.listNotes(req.user.tenantId, id);
  }

  @Post(':id/notes')
  @ApiOperation({ summary: '添加批注，可@本工作区成员' })
  addNote(@Param('id') id: string, @Request() req: any, @Body() body: { quote?: string; note?: string; mentions?: string[] }) {
    return this.collab!.addNote(req.user.tenantId, req.user.sub, id, body ?? {});
  }

  @Get(':id/compliance-archive.pdf')
  @ApiOperation({ summary: '导出内容合规档案 PDF' })
  async archive(@Param('id') id: string, @Request() req: any, @Res() res: Response) {
    const pdf = await this.collab!.archive(req.user.tenantId, req.user.sub, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="compliance-archive.pdf"');
    res.status(200).send(pdf);
  }

  @Get(':id/review-logs')
  @ApiOperation({ summary: '内容的审核记录' })
  async reviewLogs(@Param('id') id: string, @Request() req: any) {
    return this.contentService.reviewLogs(id, req.user.tenantId);
  }

  @Get(':id/assets')
  @ApiOperation({ summary: '内容的素材（正文脚本、封面、配图），由内容本身的字段组成' })
  async listAssets(@Param('id') id: string, @Request() req: any) {
    return this.contentService.listAssets(id, req.user.tenantId);
  }

  @Post(':id/assets')
  @ApiOperation({ summary: '保存素材到内容（只限草稿或已驳回；规则同更新内容）' })
  async appendAssets(@Param('id') id: string, @Request() req: any, @Body() data: AppendContentAssetsDto) {
    return this.contentService.appendAssets(id, req.user.tenantId, req.user.sub, data.assets);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取内容详情' })
  async findById(@Param('id') id: string, @Request() req: any) {
    return this.contentService.findById(id, req.user.tenantId);
  }

  @Post()
  @ApiOperation({ summary: '创建内容' })
  async create(@Request() req: any, @Body() data: CreateContentDto) {
    return this.contentService.create(req.user.tenantId, req.user.sub, data);
  }

  @Put(':id')
  @ApiOperation({ summary: '更新内容' })
  async update(@Param('id') id: string, @Request() req: any, @Body() data: UpdateContentDto) {
    return this.contentService.update(id, req.user.tenantId, req.user.sub, data);
  }

  @Post('batch-delete')
  @ApiOperation({ summary: '批量删除内容（逐条校验权限，汇总成功与失败数量）' })
  async deleteMany(@Request() req: any, @Body() data: BatchDeleteContentDto) {
    return this.contentService.deleteMany(data.ids, req.user.tenantId, { sub: req.user.sub, role: req.user.role });
  }

  @Delete(':id')
  @ApiOperation({ summary: '删除内容' })
  async delete(@Param('id') id: string, @Request() req: any) {
    return this.contentService.delete(id, req.user.tenantId, { sub: req.user.sub, role: req.user.role });
  }

  @Post(':id/submit')
  @ApiOperation({ summary: '提交审核' })
  async submitForReview(@Param('id') id: string, @Request() req: any) {
    return this.contentService.submitForReview(id, req.user.tenantId, req.user.sub);
  }

  @Post(':id/review')
  @ApiOperation({ summary: '审核内容' })
  async review(
    @Param('id') id: string,
    @Request() req: any,
    @Body() data: ReviewContentDto,
  ) {
    if (!REVIEWER_ROLES.includes(req.user.role)) {
      throw new ForbiddenException('仅工作区所有者或管理员可以审核内容');
    }
    return this.contentService.review(id, req.user.tenantId, req.user.sub, data.action, data.comment);
  }

  @Post(':id/self-confirm')
  @ApiOperation({ summary: '所有者自行确认（工作区没有其他审核人时；需二次确认，单独记录）' })
  async selfConfirm(@Param('id') id: string, @Request() req: any, @Body() data: SelfConfirmContentDto) {
    return this.contentService.selfConfirm(id, req.user.tenantId, { sub: req.user.sub, role: req.user.role }, data);
  }
}
