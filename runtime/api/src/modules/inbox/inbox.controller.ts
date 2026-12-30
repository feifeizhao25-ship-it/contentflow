import { Body, Controller, Get, Param, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DomesticOnlyGuard } from '../library/domestic-only.guard';
import { InboxService } from './inbox.service';

@ApiTags('inbox')
@ApiBearerAuth()
@UseGuards(DomesticOnlyGuard, JwtAuthGuard)
@Controller('inbox')
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get()
  @ApiOperation({ summary: '跨平台评论与私信收件箱，支持筛选与分页' })
  list(@Request() req: any, @Query() query: Record<string, string>) {
    return this.inbox.list(req.user.tenantId, query);
  }

  @Get('csv-template')
  @ApiOperation({ summary: '下载互动导入模板' })
  csvTemplate(@Res() res: Response) {
    const file = this.inbox.csvTemplate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inbox-template.csv"; filename*=UTF-8\'\'%E4%BA%92%E5%8A%A8%E6%94%B6%E4%BB%B6%E7%AE%B1%E6%A8%A1%E6%9D%BF.csv');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(file.body);
  }

  @Post('import')
  @ApiOperation({ summary: '批量导入评论或私信，支持表格或列表' })
  importItems(@Request() req: any, @Body() body: { csv?: string; items?: unknown; source?: string }) {
    return this.inbox.importPayload(req.user.tenantId, req.user.id || req.user.sub, body || {});
  }

  @Post('sync')
  @ApiOperation({ summary: '接收浏览器助手或桌面矩阵助手上报的互动' })
  sync(@Request() req: any, @Body() body: { source?: string; items?: unknown }) {
    return this.inbox.syncFromHelper(req.user.tenantId, req.user.id || req.user.sub, body || {});
  }

  @Post('send')
  @ApiOperation({ summary: '拒绝自动对外发送。回复必须人工确认' })
  refuseSend() {
    return this.inbox.refuseAutoSend();
  }

  @Post(':id/read')
  @ApiOperation({ summary: '标记已读' })
  markRead(@Request() req: any, @Param('id') id: string) {
    return this.inbox.markRead(req.user.tenantId, id);
  }

  @Post(':id/intent')
  @ApiOperation({ summary: '标记意向分级，含高意向线索' })
  markIntent(@Request() req: any, @Param('id') id: string, @Body() body: { intent?: string }) {
    return this.inbox.markIntent(req.user.tenantId, id, body?.intent);
  }

  @Post(':id/archive')
  @ApiOperation({ summary: '归档一条互动' })
  archive(@Request() req: any, @Param('id') id: string) {
    return this.inbox.archive(req.user.tenantId, id);
  }

  @Post(':id/reply-draft')
  @ApiOperation({ summary: '生成合规快捷回复草稿，不会自动发送' })
  replyDraft(@Request() req: any, @Param('id') id: string, @Body() body: { useAi?: boolean; aiDraft?: string }) {
    return this.inbox.replyDraft(req.user.tenantId, req.user.id || req.user.sub, id, body || {});
  }

  @Post(':id/copied')
  @ApiOperation({ summary: '记录草稿已复制，等待人工回填' })
  copied(@Request() req: any, @Param('id') id: string) {
    return this.inbox.markCopied(req.user.tenantId, id);
  }

  @Post(':id/mark-replied')
  @ApiOperation({ summary: '人工确认已在平台回复后标记已回复' })
  markReplied(@Request() req: any, @Param('id') id: string) {
    return this.inbox.markReplied(req.user.tenantId, req.user.id || req.user.sub, id);
  }
}
