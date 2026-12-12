import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger, Body, Controller, Get, HttpCode, Param, Post, Request, UseGuards, BadRequestException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { readFileSync } from 'fs';
import { join } from 'path';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { approveCandidate, FetchText, refreshCron, refreshEnabled, RefreshError, RefreshStore, rejectCandidate, REFRESH_TIMEZONE, runRefresh, Watchlist } from './knowledge-refresh';

const MAX_BYTES = 2_000_000;
export const realFetchText: FetchText = async (url) => {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; fenfaxia-knowledge-refresh)' } });
  if (!res.ok) throw new Error('http_' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error('too_large');
  return buf.toString('utf8');
};

const root = () => process.cwd();
export const paths = () => ({
  dir: process.env.KNOWLEDGE_REFRESH_DIR || join(root(), 'data', 'knowledge-refresh', 'state'),
  watchlist: process.env.KNOWLEDGE_REFRESH_WATCHLIST || join(root(), 'data', 'knowledge-refresh', 'watchlist.json'),
  ragDir: process.env.RAG_POLICY_DIR || join(root(), 'data', 'rag_cache'),
  cases: join(root(), 'data', 'eval', 'compliance_retrieval_zh.jsonl'),
});

@Injectable()
export class KnowledgeRefreshService {
  private readonly logger = new Logger(KnowledgeRefreshService.name);
  fetchText: FetchText = realFetchText;
  store() { return new RefreshStore(paths().dir); }
  async run(now = new Date(), env: NodeJS.ProcessEnv = process.env) {
    if (!refreshEnabled(env)) return { status: 'disabled' as const };
    const p = paths();
    const watchlist = JSON.parse(readFileSync(p.watchlist, 'utf8')) as Watchlist;
    const store = this.store();
    const out = await runRefresh(watchlist, store.state(), store.queue(), { fetchText: this.fetchText, now, ragDir: p.ragDir, casesFile: p.cases });
    store.saveState(out.state);
    store.saveQueue(out.queue);
    this.logger.log('knowledge refresh: ' + out.created.length + ' new candidate(s), ' + out.skipped.length + ' skipped');
    return { status: 'ok' as const, created: out.created.map((c) => c.id), skipped: out.skipped };
  }
  @Cron(refreshCron(), { name: 'knowledge-refresh', timeZone: REFRESH_TIMEZONE })
  async cronJob() {
    try { await this.run(); } catch (e) { this.logger.error('knowledge refresh failed: ' + (e as Error).message); }
  }
}

/** 只有 KNOWLEDGE_REVIEWER_EMAILS 里登记的账号能看队列和审核。未配置时一律拒绝。 */
@Injectable()
export class KnowledgeReviewerGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const allowed = String(process.env.KNOWLEDGE_REVIEWER_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    const email = String(ctx.switchToHttp().getRequest()?.user?.email ?? '').trim().toLowerCase();
    if (!email || !allowed.includes(email)) throw new ForbiddenException('没有知识库审核权限');
    return true;
  }
}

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
