import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { KnowledgeReviewerGuard } from '../../ai/knowledge-refresh/knowledge-refresh.service';
import { AutoEvolutionService } from './auto-evolution.service';
import { EvolutionDraft } from './auto-evolution.types';

@ApiTags('auto-evolution')
@Controller('admin/auto-evolution')
@UseGuards(JwtAuthGuard, KnowledgeReviewerGuard)
@ApiBearerAuth()
export class AutoEvolutionController {
  constructor(private readonly evolution: AutoEvolutionService) {}

  @Get('status')
  @ApiOperation({ summary: '查看定时自进化状态' })
  status() {
    return this.evolution.status();
  }

  @Get('queue')
  @ApiOperation({ summary: '管理端审核列表' })
  queue(@Query('status') status?: EvolutionDraft['status']) {
    return this.evolution.list(status);
  }

  @Post('run')
  @ApiOperation({ summary: '手动触发一次自进化，结果只进入待审核' })
  run(@Body() body: { sources?: Array<{ id?: string; source_url?: string; content?: string }>; logs?: Array<{ score?: number; text?: string }>; skills?: Array<{ id: string; body: string }> }) {
    return this.evolution.run('manual', body);
  }

  @Post('queue/:id/approve')
  @ApiOperation({ summary: '一键审核发布' })
  approve(@Param('id') id: string) {
    return this.evolution.approve(id);
  }

  @Post('rollback')
  @ApiOperation({ summary: '秒级版本回滚' })
  rollback(@Body() body: { version?: string }) {
    return this.evolution.rollback(body?.version);
  }
}
