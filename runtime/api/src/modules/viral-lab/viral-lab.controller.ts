import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ViralLabService } from './viral-lab.service';

@ApiTags('viral-lab')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('viral-lab')
export class ViralLabController {
  constructor(private readonly viralLab: ViralLabService) {}

  @Get('capabilities')
  @ApiOperation({ summary: '爆款诊断能力：是否走规则引擎离线分析' })
  capabilities() {
    return this.viralLab.capabilities();
  }

  @Get('sources')
  @ApiOperation({ summary: '可诊断的内容库作品和已发布记录' })
  sources(@Request() req: any) {
    return this.viralLab.sources(req.user.tenantId);
  }

  @Get('reports')
  @ApiOperation({ summary: '我的爆款诊断记录' })
  list(@Request() req: any) {
    return this.viralLab.list(req.user.tenantId);
  }

  @Post('diagnose')
  @ApiOperation({ summary: '对内容库作品、已发布记录或粘贴文本做爆款诊断' })
  diagnose(
    @Request() req: any,
    @Body() body: { contentId?: string; publishTaskId?: string; title?: string; body?: string; metrics?: Record<string, number> },
  ) {
    return this.viralLab.diagnose(req.user.tenantId, req.user.sub, body ?? {});
  }

  @Get('reports/:id')
  @ApiOperation({ summary: '查看一条诊断报告和复刻链路' })
  detail(@Request() req: any, @Param('id') id: string) {
    return this.viralLab.get(req.user.tenantId, id);
  }

  @Post('reports/:id/replica')
  @ApiOperation({ summary: '按诊断结果一键复刻到目标平台草稿箱' })
  replica(@Request() req: any, @Param('id') id: string, @Body() body: { platforms?: string[] }) {
    return this.viralLab.replica(req.user.tenantId, req.user.sub, id, body?.platforms ?? []);
  }
}
