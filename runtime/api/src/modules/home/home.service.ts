import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { chinaDayStart, chinaDaysApart } from '../../common/china-period';
import { EMPTY_PROFILE, ProfileAnswers } from '../library/feed';
import { Lang, TodaySignals, bindingHint, nextStep, platformBindingAvailable } from './today';
import { buildTeamHome, internationalTodayNotes, pendingItems, suggestionsForProfile, type TeamHome } from './suggestions';

const PLAN_ZH: Record<string, string> = {
  free: '免费版', starter: '入门版', creator: '创作者', pro: '专业版', team: '团队版', enterprise: '商务版',
};

const PLATFORM_ZH: Record<string, string> = {
  xhs: '小红书', xiaohongshu: '小红书', douyin: '抖音', weixin: '视频号', wechat_mp: '公众号', weibo: '微博', bilibili: 'B站', zhihu: '知乎',
};

function platformZh(id: unknown): string {
  const key = typeof id === 'string' ? id : '';
  return PLATFORM_ZH[key] || '';
}

@Injectable()
export class HomeService {
  constructor(private readonly prisma: PrismaService) {}

  async signals(tenantId: string, userId: string, now: Date): Promise<TodaySignals> {
    const since = new Date(now.getTime() - 7 * 86_400_000);
    const p = this.prisma as any;
    const [accounts, content7, drafts, pending, approved, published7, failed7, scheduled, materials, goals, generations] = await Promise.all([
      p.platformAccount.findMany({ where: { tenant_id: tenantId, status: 'active' }, select: { platform: true } }),
      p.content.count({ where: { tenant_id: tenantId, status: { not: 'deleted' }, created_at: { gte: since } } }),
      p.content.count({ where: { tenant_id: tenantId, status: 'draft' } }),
      p.content.count({ where: { tenant_id: tenantId, status: 'pending_review' } }),
      p.content.count({ where: { tenant_id: tenantId, status: 'approved', publish_tasks: { none: {} } } }),
      p.publishTask.count({ where: { tenant_id: tenantId, status: { in: ['published', 'manual_done'] }, OR: [{ created_at: { gte: since } }, { completed_at: { gte: since } }] } }),
      p.publishTask.count({ where: { tenant_id: tenantId, status: 'failed', created_at: { gte: since } } }),
      p.publishTask.count({
        where: {
          tenant_id: tenantId,
          status: { in: ['pending', 'queued', 'manual_pending'] },
          OR: [{ scheduled_at: { gt: now } }, { status: 'manual_pending', scheduled_at: null }],
        },
      }),
      p.material.count({ where: { tenant_id: tenantId } }),
      p.growthGoal ? p.growthGoal.count({ where: { user_id: userId, status: 'active' } }) : 0,
      p.aIGeneration ? p.aIGeneration.count({ where: { tenant_id: tenantId, status: 'success', created_at: { gte: since } } }) : 0,
    ]);
    const platforms = [...new Set<string>(accounts.map((a: { platform: string }) => a.platform).filter(Boolean))].sort();
    return {
      accounts: accounts.length, platforms, content_7d: content7, drafts, pending_review: pending, approved_unpublished: approved,
      published_7d: published7, failed_7d: failed7, scheduled_upcoming: scheduled, materials, active_goals: goals,
      generated_unsaved: content7 > 0 ? 0 : generations,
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

  private async personaConfig(tenantId: string): Promise<{ platforms: string; audience: string; tone: string }> {
    const empty = { platforms: '', audience: '', tone: '' };
    const find = (this.prisma as any).persona?.findFirst;
    if (typeof find !== 'function') return empty;
    const row = await find.call((this.prisma as any).persona, {
      where: { tenant_id: tenantId },
      orderBy: { updated_at: 'desc' },
      select: { config: true },
    });
    const cfg = row?.config && typeof row.config === 'object' ? row.config as { platforms?: unknown; audience?: unknown; tone?: unknown } : {};
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    return { platforms: text(cfg.platforms), audience: text(cfg.audience), tone: text(cfg.tone) };
  }

  private async tenantPlan(tenantId: string): Promise<string> {
    const find = (this.prisma as any).tenant?.findUnique;
    if (typeof find !== 'function') return '';
    const tenant = await find.call((this.prisma as any).tenant, { where: { id: tenantId }, select: { plan: true } });
    return typeof tenant?.plan === 'string' ? tenant.plan : '';
  }

  private async teamView(tenantId: string, pendingCount: number, pending: Array<{ id?: unknown; title?: unknown }>): Promise<TeamHome | null> {
    if (await this.tenantPlan(tenantId) !== 'team') return null;
    const p = this.prisma as any;
    const members = typeof p.user?.findMany === 'function'
      ? await p.user.findMany({ where: { tenant_id: tenantId, status: 'active' }, select: { id: true, name: true, role: true }, take: 8 })
      : [];
    const names = new Map<string, string>((Array.isArray(members) ? members : []).map((row: { id?: string; name?: string }) => [String(row.id ?? ''), typeof row.name === 'string' ? row.name : '']));
    const nameOf = (userId: unknown) => names.get(String(userId ?? '')) ?? '';
    const logs = typeof p.activityLog?.findMany === 'function'
      ? await p.activityLog.findMany({ where: { tenant_id: tenantId }, orderBy: { created_at: 'desc' }, take: 12, select: { id: true, action: true, user_id: true, created_at: true, details: true } })
      : [];
    const contents = typeof p.content?.findMany === 'function'
      ? await p.content.findMany({ where: { tenant_id: tenantId, status: { not: 'deleted' } }, orderBy: { created_at: 'desc' }, take: 5, select: { id: true, title: true, created_by: true, created_at: true } })
      : [];
    const reviews = typeof p.reviewLog?.findMany === 'function'
      ? await p.reviewLog.findMany({ where: { content: { tenant_id: tenantId } }, orderBy: { created_at: 'desc' }, take: 5, select: { id: true, action: true, reviewer_id: true, created_at: true, content: { select: { title: true } } } })
      : [];
    const tasks = typeof p.publishTask?.findMany === 'function'
      ? await p.publishTask.findMany({
        where: { tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        take: 8,
        select: {
          id: true, created_by: true, created_at: true, completed_at: true, status: true,
          content: { select: { title: true } },
          platform_content: { select: { platform: true } },
          platform_account: { select: { platform: true } },
        },
      })
      : [];
    const stats = typeof p.contentStats?.findMany === 'function'
      ? await p.contentStats.findMany({
        where: { source: 'user', publish_task: { tenant_id: tenantId } },
        orderBy: { recorded_at: 'desc' },
        take: 5,
        select: {
          id: true, recorded_at: true,
          publish_task: { select: { created_by: true, content: { select: { title: true } }, platform_content: { select: { platform: true } } } },
        },
      })
      : [];
    const stamped = (value: unknown) => {
      const time = value instanceof Date ? value.getTime() : Date.parse(String(value ?? ''));
      return Number.isFinite(time) ? time : 0;
    };
    const visibleLogs = (Array.isArray(logs) ? logs : []).filter((row: { action?: string; details?: unknown }) => {
      if (row.action === 'publish.manual_done' || row.action === 'engagement.recorded') return false;
      if (row.action !== 'compliance.check') return true;
      const details = row.details && typeof row.details === 'object' ? row.details as { automatic?: boolean } : {};
      return details.automatic !== true;
    });
    const activity = [
      ...visibleLogs.map((row: { id?: string; action?: string; user_id?: string; created_at?: unknown }) => ({
        id: String(row.id ?? ''), action: row.action, user_name: nameOf(row.user_id), at: stamped(row.created_at),
      })),
      ...(Array.isArray(contents) ? contents : []).map((row: { id?: string; title?: string; created_by?: string; created_at?: unknown }) => ({
        id: `content:${row.id}`, action: 'content.created', user_name: nameOf(row.created_by), detail: row.title, at: stamped(row.created_at),
      })),
      ...(Array.isArray(reviews) ? reviews : []).map((row: { id?: string; action?: string; reviewer_id?: string; created_at?: unknown; content?: { title?: string } }) => ({
        id: `review:${row.id}`, action: row.action, user_name: nameOf(row.reviewer_id), detail: row.content?.title, at: stamped(row.created_at),
      })),
      ...(Array.isArray(tasks) ? tasks : []).flatMap((row: { id?: string; created_by?: string; created_at?: unknown; completed_at?: unknown; status?: string; content?: { title?: string }; platform_content?: { platform?: string }; platform_account?: { platform?: string } }) => {
        const platform = platformZh(row.platform_content?.platform || row.platform_account?.platform);
        const created = { id: `task:${row.id}`, action: 'publish.created', user_name: nameOf(row.created_by), detail: row.content?.title, platform, at: stamped(row.created_at) };
        const done = (row.status === 'manual_done' || row.status === 'published') && row.completed_at
          ? [{ id: `done:${row.id}`, action: 'publish.manual_done', user_name: nameOf(row.created_by), detail: row.content?.title, platform, at: stamped(row.completed_at) }]
          : [];
        return [created, ...done];
      }),
      ...(Array.isArray(stats) ? stats : []).map((row: { id?: string; recorded_at?: unknown; publish_task?: { created_by?: string; content?: { title?: string }; platform_content?: { platform?: string } } }) => ({
        id: `stats:${row.id}`, action: 'engagement.recorded', user_name: nameOf(row.publish_task?.created_by), detail: row.publish_task?.content?.title, platform: platformZh(row.publish_task?.platform_content?.platform), at: stamped(row.recorded_at),
      })),
    ].filter((row) => row.id).sort((a, b) => b.at - a.at).slice(0, 5);
    return buildTeamHome({
      pendingCount,
      pending,
      members: Array.isArray(members) ? members : [],
      activity,
    });
  }

  async weekSteps(tenantId: string) {
    const p = this.prisma as any;
    const count = async (delegate: any, where: object) => (typeof delegate?.count === 'function' ? delegate.count({ where }) : 0);
    const persona = typeof p.persona?.findFirst === 'function'
      ? await p.persona.findFirst({ where: { tenant_id: tenantId }, select: { audience: true, config: true } })
      : null;
    const [contents, activityChecks, reviewChecks, tasks, notes] = await Promise.all([
      count(p.content, { tenant_id: tenantId, status: { not: 'deleted' } }),
      count(p.activityLog, { tenant_id: tenantId, action: { in: ['compliance.recheck', 'compliance.check'] } }),
      count(p.reviewLog, { action: { in: ['submit', 'approve', 'reject', 'self_confirm', 'compliance_recheck'] }, content: { tenant_id: tenantId } }),
      count(p.publishTask, { tenant_id: tenantId }),
      count(p.contentStats, { source: 'user', publish_task: { tenant_id: tenantId } }),
    ]);
    const checks = activityChecks + reviewChecks;
    const answered = Boolean(persona?.audience || (persona?.config && typeof persona.config === 'object' && (persona.config as { platforms?: string }).platforms));
    const done = [
      answered ? '回答三个问题' : '',
      contents > 0 ? '生成首篇' : '',
      checks > 0 ? '完成合规检查' : '',
      tasks > 0 ? '打开发布材料' : '',
      notes > 0 ? '记下发布' : '',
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
    const persona = lang === 'zh' ? await this.personaConfig(user.tenantId) : { platforms: '', audience: '', tone: '' };
    const plan = lang === 'zh' ? await this.tenantPlan(user.tenantId) : '';
    const extra = lang === 'zh'
      ? { suggestions: suggestionsForProfile(profile, { platforms: signals.platforms, chosenPlatforms: persona.platforms, personaAudience: persona.audience, personaTone: persona.tone, plan, published7d: signals.published_7d, day, lastContent: last, bindingAvailable }), pending_items: pendingItems(pending), binding_hint: bindingHint(signals, lang, bindingAvailable), team: await this.teamView(user.tenantId, signals.pending_review, pending) }
      : { notes: internationalTodayNotes({ jobRole: profile.jobRole, platforms: signals.platforms, published7d: signals.published_7d, timezone }) };
    return {
      generated_for: day,
      timezone,
      language: lang,
      signals,
      next_step: nextStep(signals, lang, lang === 'zh', {
        bindingAvailable,
        profile: lang === 'zh' ? {
          industry: profile.industry,
          jobRole: profile.jobRole,
          platforms: persona.platforms,
          planLabel: PLAN_ZH[plan] || '',
        } : undefined,
      }),
      ...extra,
      data_source: 'your_workspace_activity',
    };
  }
}
