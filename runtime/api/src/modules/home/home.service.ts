import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { chinaDayStart, chinaDaysApart } from '../../common/china-period';
import { EMPTY_PROFILE, ProfileAnswers } from '../library/feed';
import { Lang, TodaySignals, bindingHint, nextStep, platformBindingAvailable } from './today';
import { internationalTodayNotes, pendingItems, suggestionsForProfile } from './suggestions';

@Injectable()
export class HomeService {
  constructor(private readonly prisma: PrismaService) {}

  async signals(tenantId: string, userId: string, now: Date): Promise<TodaySignals> {
    const since = new Date(now.getTime() - 7 * 86_400_000);
    const p = this.prisma as any;
    const [accounts, content7, drafts, pending, approved, published7, failed7, scheduled, materials, goals] = await Promise.all([
      p.platformAccount.findMany({ where: { tenant_id: tenantId, status: 'active' }, select: { platform: true } }),
      p.content.count({ where: { tenant_id: tenantId, status: { not: 'deleted' }, created_at: { gte: since } } }),
      p.content.count({ where: { tenant_id: tenantId, status: 'draft' } }),
      p.content.count({ where: { tenant_id: tenantId, status: 'pending_review' } }),
      p.content.count({ where: { tenant_id: tenantId, status: 'approved', publish_tasks: { none: {} } } }),
      p.publishTask.count({ where: { tenant_id: tenantId, status: { in: ['published', 'manual_done'] }, created_at: { gte: since } } }),
      p.publishTask.count({ where: { tenant_id: tenantId, status: 'failed', created_at: { gte: since } } }),
      p.publishTask.count({ where: { tenant_id: tenantId, status: { in: ['pending', 'queued', 'manual_pending'] }, scheduled_at: { gt: now } } }),
      p.material.count({ where: { tenant_id: tenantId } }),
      p.growthGoal ? p.growthGoal.count({ where: { user_id: userId, status: 'active' } }) : 0,
    ]);
    const platforms = [...new Set<string>(accounts.map((a: { platform: string }) => a.platform).filter(Boolean))].sort();
    return {
      accounts: accounts.length, platforms, content_7d: content7, drafts, pending_review: pending, approved_unpublished: approved,
      published_7d: published7, failed_7d: failed7, scheduled_upcoming: scheduled, materials, active_goals: goals,
    };
  }

  /** 增长计划用：只给用户编号，租户从用户记录里取（growth 的查询按 user_id，控制器不传 tenantId）。 */
  async signalsForUser(userId: string, now = new Date()): Promise<TodaySignals> {
    const u = await (this.prisma as any).user.findUnique({ where: { id: userId }, select: { tenant_id: true } });
    return this.signals(u?.tenant_id ?? '', userId, now);
  }

  private async profile(userId: string): Promise<ProfileAnswers> {
    const find = (this.prisma as any).user?.findUnique;
    if (typeof find !== 'function') return EMPTY_PROFILE;
    const row = await find.call((this.prisma as any).user, {
      where: { id: userId },
      select: { industry: true, job_role: true, growth_stage: true, province: true },
    });
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    return {
      industry: text(row?.industry),
      jobRole: text(row?.job_role),
      growthStage: text(row?.growth_stage),
      province: text(row?.province),
    };
  }

  private async pendingRows(tenantId: string): Promise<Array<{ id?: unknown; title?: unknown }>> {
    const findMany = (this.prisma as any).content?.findMany;
    if (typeof findMany !== 'function') return [];
    const rows = await findMany.call((this.prisma as any).content, {
      where: { tenant_id: tenantId, status: 'pending_review' },
      select: { id: true, title: true },
      orderBy: { created_at: 'desc' },
      take: 5,
    });
    return Array.isArray(rows) ? rows : [];
  }

  private async chosenPlatforms(tenantId: string): Promise<string> {
    const find = (this.prisma as any).persona?.findFirst;
    if (typeof find !== 'function') return '';
    const row = await find.call((this.prisma as any).persona, {
      where: { tenant_id: tenantId },
      orderBy: { updated_at: 'desc' },
      select: { config: true },
    });
    const platforms = row?.config && typeof row.config === 'object' ? (row.config as { platforms?: unknown }).platforms : '';
    return typeof platforms === 'string' ? platforms.trim() : '';
  }

  private async teamView(tenantId: string, pending: number): Promise<{ pending_review: number } | null> {
    const find = (this.prisma as any).tenant?.findUnique;
    if (typeof find !== 'function') return null;
    const tenant = await find.call((this.prisma as any).tenant, { where: { id: tenantId }, select: { plan: true } });
    return tenant?.plan === 'team' ? { pending_review: pending } : null;
  }

  async weekSteps(tenantId: string) {
    const p = this.prisma as any;
    const count = async (delegate: any, where: object) => (typeof delegate?.count === 'function' ? delegate.count({ where }) : 0);
    const persona = typeof p.persona?.findFirst === 'function'
      ? await p.persona.findFirst({ where: { tenant_id: tenantId }, select: { audience: true, config: true } })
      : null;
    const [contents, checks, tasks, notes, goals] = await Promise.all([
      count(p.content, { tenant_id: tenantId, status: { not: 'deleted' } }),
      count(p.activityLog, { tenant_id: tenantId, action: 'compliance.recheck' }),
      count(p.publishTask, { tenant_id: tenantId }),
      count(p.contentStats, { source: 'user' }),
      count(p.growthGoal, { status: 'active' }),
    ]);
    const answered = Boolean(persona?.audience || (persona?.config && typeof persona.config === 'object' && (persona.config as { platforms?: string }).platforms));
    const done = [
      answered ? '回答三个问题' : '',
      contents > 0 ? '生成首篇' : '',
      checks > 0 ? '完成合规检查' : '',
      tasks > 0 ? '打开发布材料' : '',
      notes > 0 || goals > 0 ? '记下发布' : '',
    ].filter(Boolean);
    return { done };
  }

  private async lastContent(tenantId: string, now: Date): Promise<{ title: string; daysAgo: number } | null> {
    const findFirst = (this.prisma as any).content?.findFirst;
    if (typeof findFirst !== 'function') return null;
    const row = await findFirst.call((this.prisma as any).content, {
      where: { tenant_id: tenantId, status: { not: 'deleted' } },
      select: { title: true, created_at: true },
      orderBy: { created_at: 'desc' },
    });
    if (!row || typeof row.title !== 'string' || !row.title.trim()) return null;
    const created = row.created_at instanceof Date ? row.created_at.getTime() : Date.parse(String(row.created_at));
    const daysAgo = Number.isFinite(created) ? chinaDaysApart(now, new Date(created)) : 0;
    return { title: row.title.trim(), daysAgo };
  }

  async today(user: { id: string; tenantId: string }, now = new Date()) {
    const lang: Lang = process.env.MARKET_REGION === 'global' ? 'en' : 'zh';
    const bindingAvailable = platformBindingAvailable();
    const [signals, profile, pending, last] = await Promise.all([
      this.signals(user.tenantId, user.id, now),
      this.profile(user.id),
      this.pendingRows(user.tenantId),
      this.lastContent(user.tenantId, now),
    ]);
    const timezone = lang === 'zh' ? 'Asia/Shanghai' : 'UTC';
    const day = lang === 'zh'
      ? new Date(chinaDayStart(now).getTime() + 8 * 3600_000).toISOString().slice(0, 10)
      : now.toISOString().slice(0, 10);
    const extra = lang === 'zh'
      ? { suggestions: suggestionsForProfile(profile, { platforms: signals.platforms, chosenPlatforms: await this.chosenPlatforms(user.tenantId), published7d: signals.published_7d, day, lastContent: last, bindingAvailable }), pending_items: pendingItems(pending), binding_hint: bindingHint(signals, lang, bindingAvailable), team: await this.teamView(user.tenantId, signals.pending_review) }
      : { notes: internationalTodayNotes({ jobRole: profile.jobRole, platforms: signals.platforms, published7d: signals.published_7d, timezone }) };
    return {
      generated_for: day,
      timezone,
      language: lang,
      signals,
      next_step: nextStep(signals, lang, lang === 'zh', { bindingAvailable }),
      ...extra,
      data_source: 'your_workspace_activity',
    };
  }
}
