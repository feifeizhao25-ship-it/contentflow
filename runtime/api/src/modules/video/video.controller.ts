import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { VideoService } from './video.service';

@ApiTags('video')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('video')
export class VideoController {
  constructor(private readonly video: VideoService) {}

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
