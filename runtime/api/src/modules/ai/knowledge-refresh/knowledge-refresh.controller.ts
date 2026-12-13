import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { approveCandidate, refreshEnabled, RefreshError, rejectCandidate } from './knowledge-refresh';
import { KnowledgeRefreshService, KnowledgeReviewerGuard, paths } from './knowledge-refresh.service';

@Controller('ai/knowledge-refresh')
@UseGuards(JwtAuthGuard, KnowledgeReviewerGuard)
export class KnowledgeRefreshController {
  constructor(private readonly service: KnowledgeRefreshService) {}
  /** 审核台用：能走到这里说明已通过审核人守卫。只回报开关状态，不回报名单。 */
  @Get('access')
  access() { return { reviewer: true, refresh_enabled: refreshEnabled() }; }
  @Get('candidates')
  list() { return this.service.store().queue().candidates.filter((c) => c.review_status === '待审核'); }
  @Get('history')
  history() { return this.service.store().queue().candidates.filter((c) => c.review_status !== '待审核'); }
  @Post('run')
  @HttpCode(200)
  run() { return this.service.run(); }
  @Post('candidates/:id/approve')
  @HttpCode(200)
  approve(@Param('id') id: string, @Body() body: { reviewer?: string; content?: string; note?: string }) {
    const store = this.service.store();
    const queue = store.queue();
    try { const c = approveCandidate(queue, id, String(body?.reviewer ?? ''), paths().ragDir, { content: body?.content, note: body?.note }); store.saveQueue(queue); return c; }
    catch (e) { if (e instanceof RefreshError) throw new BadRequestException(e.message); throw e; }
  }
  @Post('candidates/:id/reject')
  @HttpCode(200)
  reject(@Param('id') id: string, @Body() body: { reviewer?: string; note?: string }) {
    const store = this.service.store();
    const queue = store.queue();
    try { const c = rejectCandidate(queue, id, String(body?.reviewer ?? ''), body?.note ?? ''); store.saveQueue(queue); return c; }
    catch (e) { if (e instanceof RefreshError) throw new BadRequestException(e.message); throw e; }
  }
}
