import { Body, Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { EvolutionService } from './evolution.service';

@ApiTags('growth-evolution')
@Controller('growth')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class EvolutionController {
  constructor(private readonly evolution: EvolutionService) {}

  @Get('evolution/status')
  @ApiOperation({ summary: '查看技能与合规资料自进化状态' })
  status() {
    return this.evolution.status();
  }

  @Post('evolution/run')
  @ApiOperation({ summary: '手动触发一次自进化，未过门禁不会发布' })
  run(@Body() body: { kind?: 'daily' | 'weekly' | 'manual' }) {
    return this.evolution.run(body?.kind ?? 'manual');
  }

  @Post('evolution/rollback')
  @ApiOperation({ summary: '回滚到上一份通过门禁的快照' })
  rollback(@Body() body: { version?: string }) {
    return this.evolution.rollback(body?.version);
  }

  @Post('feedback')
  @ApiOperation({ summary: '记录点赞、点踩、复制、采纳或发布表现，回流效用账本' })
  feedback(@Request() req: { user: { tenantId: string } }, @Body() body: { skillId?: string; sourceId?: string; action?: string }) {
    return this.evolution.feedback({ tenantId: req.user.tenantId, ...body });
  }
}
