import { Controller, Post, Get, Body, Param, Query, UseGuards, Request, Res, HttpCode } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PublishService } from './publish.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { normalizePaging } from '../../common/pagination';
import { CreatePublishTaskDto } from './dto/create-publish-task.dto';
import { ConfirmManualPublishDto, CreateManualPublishDto } from './dto/create-manual-publish.dto';
import { RetryPublishTasksDto } from './dto/retry-publish-tasks.dto';
import { parsePublishTaskFilter, publishLogFileName } from './publish-log';

@ApiTags('publish')
@Controller('publish')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PublishController {
  constructor(private readonly publishService: PublishService) {}

  @Post('tasks')
  @ApiOperation({ summary: '创建发布任务' })
  async createTask(@Request() req: any, @Body() body: CreatePublishTaskDto) {
    return this.publishService.createTask(req.user.tenantId, req.user.sub, body as Parameters<PublishService['createTask']>[2]);
  }

  @Get('channels')
  @ApiOperation({ summary: '发布通道：公众号是否已配置，以及人工确认平台' })
  channelStatus() {
    return this.publishService.channelStatus();
  }

  @Post('wechat-mp')
  @ApiOperation({ summary: '微信公众号 freepublish（需企业主体认证）' })
  publishWechatMp(@Request() req: any, @Body() body: { contentId: string; mediaId?: string; riskAcknowledged?: boolean }) {
    return this.publishService.publishWechatMp(req.user.tenantId, req.user.sub, body);
  }

  @Post('manual-tasks')
  @ApiOperation({ summary: '创建人工确认发布任务（抖音、小红书、B站、视频号、微博、知乎）' })
  async createManualTasks(@Request() req: any, @Body() body: CreateManualPublishDto) {
    return this.publishService.createManualTasks(req.user.tenantId, req.user.sub, body);
  }

  @Get('tasks/:id/manual-kit')
  @ApiOperation({ summary: '人工发布素材：文案（含 AI 标识）、封面地址、平台操作说明' })
  async getManualKit(@Param('id') id: string, @Request() req: any) {
    return this.publishService.getManualKit(id, req.user.tenantId);
  }

  @Post('tasks/:id/reschedule')
  @ApiOperation({ summary: '改期。已发布的不能改；同一账号同一分钟冲突时拒绝' })
  reschedule(@Param('id') id: string, @Request() req: any, @Body() body: { scheduledAt?: string }) {
    return this.publishService.rescheduleTask(id, req.user.tenantId, req.user.sub, String(body?.scheduledAt ?? ''));
  }

  @Post('placeholders')
  @ApiOperation({ summary: '在日历上创建只有标题和平台的计划占位' })
  placeholder(@Request() req: any, @Body() body: { title?: string; platform?: string; scheduledAt?: string }) {
    return this.publishService.createPlaceholder(req.user.tenantId, req.user.sub, body ?? {});
  }

  @Post('tasks/:id/manual-done')
  @ApiOperation({ summary: '确认已在平台手动发布，可回填作品链接（只保存链接）' })
  async confirmManual(@Param('id') id: string, @Request() req: any, @Body() body: ConfirmManualPublishDto) {
    return this.publishService.confirmManualPublished(id, req.user.tenantId, body?.postUrl);
  }

  @Get('tasks')
  @ApiOperation({ summary: '获取发布任务列表（可按关键词、平台、状态、日期筛选）' })
  async getTasks(
    @Request() req: any,
    @Query('status') status?: string,
    @Query('page') page?: number,
    @Query('pageSize') pageSize?: number,
    @Query('keyword') keyword?: string,
    @Query('platform') platform?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const paging = normalizePaging(page, pageSize);
    const filter = parsePublishTaskFilter({ status, keyword, platform, from, to });
    return this.publishService.getTasks(req.user.tenantId, { filter, page: paging.page, pageSize: paging.pageSize });
  }

  @Get('tasks/export')
  @ApiOperation({ summary: '导出本工作区的发布日志（CSV，中文表头，与列表同一筛选条件）' })
  async exportTasks(
    @Request() req: any,
    @Res() res: Response,
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
    @Query('platform') platform?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const filter = parsePublishTaskFilter({ status, keyword, platform, from, to });
    const { csv, rows, truncated } = await this.publishService.exportTasksCsv(req.user.tenantId, filter);
    const name = publishLogFileName();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name.ascii}"; filename*=UTF-8''${encodeURIComponent(name.utf8)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Rows', String(rows));
    res.setHeader('X-Export-Truncated', truncated ? '1' : '0');
    res.status(200).send(csv);
  }

  @Post('tasks/retry')
  @HttpCode(200)
  @ApiOperation({ summary: '批量重试失败的任务（逐条返回结果与原因）' })
  async retryTasks(@Request() req: any, @Body() body: RetryPublishTasksDto) {
    return this.publishService.retryTasks(body.taskIds, req.user.tenantId);
  }

  @Post('tasks/:id/retry')
  @ApiOperation({ summary: '重试失败的任务' })
  async retryTask(@Param('id') id: string, @Request() req: any) {
    return this.publishService.retryTask(id, req.user.tenantId);
  }

  @Post('tasks/:id/cancel')
  @ApiOperation({ summary: '取消任务' })
  async cancelTask(@Param('id') id: string, @Request() req: any) {
    return this.publishService.cancelTask(id, req.user.tenantId);
  }
}
