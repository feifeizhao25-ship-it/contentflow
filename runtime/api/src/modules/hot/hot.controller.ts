import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { HotService } from './hot.service';
import { TopicIdeaService } from './topic-idea.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

@ApiTags('hot')
@Controller('hot')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class HotController {
  constructor(private readonly hotService: HotService, private readonly topics: TopicIdeaService) {}

  @Get('list')
  @ApiOperation({ summary: '获取热点榜单' })
  async getList(@Query('platform') platform: string, @Query('category') category?: string) {
    return this.hotService.getHotList(platform || 'xhs', category);
  }

  @Get('source')
  @ApiOperation({ summary: '授权热点源接入状态。未签约时返回待签约，不编造榜单' })
  sourceStatus() {
    return this.hotService.adapterStatus();
  }

  @Get('ideas')
  @ApiOperation({ summary: '选题收集箱。只返回本租户保存的文字、链接和摘要，不抓取页面' })
  ideas(@Request() req: any) {
    return this.topics.list(req.user.tenantId);
  }

  @Post('ideas')
  @ApiOperation({ summary: '添加选题。链接只保存 URL 和用户填写的摘要' })
  addIdea(@Request() req: any, @Body() body: { text?: string; url?: string; summary?: string; tags?: string[]; priority?: string }) {
    return this.topics.create(req.user.tenantId, req.user.sub, body ?? {});
  }

  @Patch('ideas/:id')
  @ApiOperation({ summary: '编辑本租户的手动选题' })
  updateIdea(@Param('id') id: string, @Request() req: any, @Body() body: { text?: string; url?: string; summary?: string; tags?: string[]; priority?: string }) {
    return this.topics.update(req.user.tenantId, id, body ?? {});
  }

  @Delete('ideas/:id')
  @ApiOperation({ summary: '删除本租户的手动选题' })
  deleteIdea(@Param('id') id: string, @Request() req: any) {
    return this.topics.remove(req.user.tenantId, id);
  }

  @Post('ideas/:id/schedule')
  @ApiOperation({ summary: '把选题排进某一天，生成日历占位前先记下日期' })
  scheduleIdea(@Param('id') id: string, @Request() req: any, @Body() body: { scheduledOn?: string }) {
    return this.topics.schedule(req.user.tenantId, id, String(body?.scheduledOn ?? ''));
  }
}
