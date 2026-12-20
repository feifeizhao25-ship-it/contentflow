import { Body, Controller, Get, Optional, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { VideoService } from './video.service';
import { StoryboardService } from './storyboard.service';

@ApiTags('video')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('video')
export class VideoController {
  constructor(
    private readonly video: VideoService,
    @Optional() private readonly storyboard?: StoryboardService,
  ) {}

  @Post('storyboards')
  @ApiOperation({ summary: '生成结构化多镜头分镜脚本' })
  createStoryboard(@Request() req: any, @Body() body: { topic?: string; title?: string; body?: string; content?: string; sourceText?: string; platform?: string; contentId?: string }) {
    return this.storyboard!.create(req.user.tenantId, req.user.sub, body ?? {});
  }

  @Get('storyboards')
  @ApiOperation({ summary: '我的分镜列表' })
  listStoryboards(@Request() req: any) {
    return this.storyboard!.list(req.user.tenantId);
  }

  @Get('storyboards/:id')
  storyboardDetail(@Request() req: any, @Param('id') id: string) {
    return this.storyboard!.get(req.user.tenantId, id);
  }

  @Post('storyboards/:id/shots/:index/generate')
  generateShot(@Request() req: any, @Param('id') id: string, @Param('index') index: string, @Body() body: { confirmFee?: boolean }) {
    return this.storyboard!.generateShot(req.user.tenantId, req.user.sub, id, index, body?.confirmFee);
  }

  @Post('storyboards/:id/generate-all')
  generateAll(@Request() req: any, @Param('id') id: string, @Body() body: { confirmFee?: boolean }) {
    return this.storyboard!.generateAll(req.user.tenantId, req.user.sub, id, body?.confirmFee);
  }

  @Get('storyboards/:id/export')
  exportStoryboard(@Request() req: any, @Param('id') id: string) {
    return this.storyboard!.exportPack(req.user.tenantId, id);
  }

  @Get('pricing')
  @ApiOperation({ summary: '≤20 秒短视频价目（不列入会员）' })
  pricing() {
    return this.video.pricing();
  }

  @Get('wallet')
  @ApiOperation({ summary: '单独的视频秒数余额、加油包和订单' })
  wallet(@Request() req: any) {
    return this.video.wallet(req.user.tenantId);
  }

  @Post('purchase')
  @ApiOperation({ summary: '模拟购买视频加油包或单条时长' })
  purchase(@Request() req: any, @Body() body: { sku?: string }) {
    return this.video.purchase(req.user.tenantId, req.user.sub, body?.sku);
  }

  @Post('generate')
  @ApiOperation({ summary: '生成不超过 20 秒的短视频' })
  generate(@Request() req: any, @Body() body: Record<string, unknown>) {
    return this.video.generate(req.user.tenantId, req.user.sub, body ?? {});
  }

  @Get('jobs')
  @ApiOperation({ summary: '我的短视频任务' })
  jobs(@Request() req: any) {
    return this.video.listJobs(req.user.tenantId);
  }

  @Get('jobs/:id')
  @ApiOperation({ summary: '查询一条短视频任务' })
  job(@Request() req: any, @Param('id') id: string) {
    return this.video.getJob(req.user.tenantId, id);
  }
}
