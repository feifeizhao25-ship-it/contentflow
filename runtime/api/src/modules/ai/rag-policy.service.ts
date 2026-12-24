import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import path from 'path';
import { humanReviewerName } from './compliance/compliance-rule.record';
import { rankPolicySources } from './compliance-retrieval';

export interface RagPolicySource {
  id: string;
  source_url: string;
  source_name: string;
  published_at: string;
  retrieved_at: string;
  /** 人工复核：复核人对照原文确认内容仍然有效后填写（scripts/review_rag_source.py）。 */
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  jurisdiction: string;
  source_tier: string;
  review_status: string;
  /** false：未发布。缺省时沿用 review_status 判断。 */
  published?: boolean;
  /** 专项到期日。过了这一天就不再当作有效资料，也不会自动延期。 */
  expires_at?: string | null;
  auto_extend?: boolean;
  platforms: string[];
  topics: string[];
  content: string;
  authorization_source?: string | null;
  expiry_notice?: string | null;
  freshness_badge?: string | null;
}

export function ownerApprovedSource(record: { authorization_source?: string | null; review_status?: string }): boolean {
  return record.authorization_source === 'owner_approved' || record.review_status === '已启用';
}

export const COMPLIANCE_REVIEW_NOTICE = '合规规则资料需要人工复核';

/** 已过期的专项不展示、不自动延期。复核状态以「已过期」开头，或到期日已过，都算过期。 */
export function policyRecordExpired(record: { review_status?: string; expires_at?: string | null }, now = Date.now()): boolean {
  if (String(record.review_status ?? '').startsWith('已过期')) return true;
  const expires = record.expires_at ? Date.parse(record.expires_at) : NaN;
  return Number.isFinite(expires) && expires <= now;
}
/** 到期前多少天开始提醒运营。 */
export const REVIEW_REMINDER_DAYS = 5;

export interface RagSourceStatus {
  id: string;
  name: string;
  /** 最近一次有效核对时间：人工复核时间（有复核人时）或抓取时间 */
  lastCheckedAt: string | null;
  checkedBy: 'review' | 'retrieval';
  daysSinceCheck: number | null;
  daysLeft: number | null;
  state: 'current' | 'due_soon' | 'stale' | 'invalid' | 'unreviewed';
  sourceUrl: string | null;
  publishedAt: string | null;
}

export interface RagFreshnessReport {
  maxAgeDays: number;
  total: number;
  current: number;
  needsReview: boolean;
  /** normal：资料在有效期内。conservative：有过期或无效资料，生成仍可用，检查更严，发布前须人工确认。 */
  mode: 'normal' | 'conservative';
  /** 过期不会停用生成。 */
  generationAvailable: true;
  notice: string | null;
  /** 给普通成员看的短句。管理员看 notice。 */
  userNotice: string | null;
  sources: RagSourceStatus[];
}

export const CONSERVATIVE_USER_NOTICE_EN = "Today's compliance check is more conservative, so please confirm before you publish. This is not legal advice.";
export const CONSERVATIVE_USER_NOTICE = '今天的合规检查会更保守，发布前需要你自行确认。这不是法律意见。';

const DAY = 86_400_000;
const ALLOWED_ORIGINS = [
  'https://www.cac.gov.cn',
  'https://www.gov.cn',
  'https://www.samr.gov.cn',
  'https://openstd.samr.gov.cn',
  'https://www.bilibili.com',
];

/**
 * 时效以「最近一次核对」为准：有复核人与复核时间（且不早于抓取、不晚于现在）时用复核时间，
 * 否则用抓取时间。不允许只改日期「骗过」时效检查——复核必须写明复核人。
 */
export function lastCheckedAt(record: Partial<RagPolicySource>, now: number): { at: number; by: 'review' | 'retrieval' } | null {
  const retrieved = Date.parse(String(record.retrieved_at ?? ''));
  if (!Number.isFinite(retrieved) || retrieved > now) return null;
  const reviewer = humanReviewerName(record.reviewed_by);
  const reviewed = Date.parse(String(record.reviewed_at ?? ''));
  if (reviewer && Number.isFinite(reviewed) && reviewed >= retrieved && reviewed <= now) return { at: reviewed, by: 'review' };
  return { at: retrieved, by: 'retrieval' };
}

/**
 * 横幅按真实原因写。未人工审核不能写成「超过 N 天未核对」。
 * 只有 state 为 stale 的资料才提超过 maxAgeDays。
 */
export function freshnessNotice(
  report: { sources: RagSourceStatus[]; maxAgeDays: number; total: number },
  global = false,
): string | null {
  const { sources, maxAgeDays, total } = report;
  const unreviewed = sources.filter((source) => source.state === 'unreviewed');
  const stale = sources.filter((source) => source.state === 'stale');
  const invalid = sources.filter((source) => source.state === 'invalid');
  if (total > 0 && unreviewed.length + stale.length + invalid.length === 0) return null;
  if (global) {
    const reasons: string[] = [];
    if (unreviewed.length) reasons.push(`${unreviewed.length} source(s) were collected automatically and have no named reviewer`);
    if (stale.length) reasons.push(`${stale.length} source(s) were last checked more than ${maxAgeDays} days ago`);
    if (invalid.length) reasons.push(`${invalid.length} source(s) could not be read`);
    if (!reasons.length) reasons.push('no compliance source is on file');
    return `Compliance sources need a human review: ${reasons.join('; ')}. AI generation still works, but these sources are not cited, and a person must confirm before publishing.`;
  }
  const bits: string[] = [];
  if (unreviewed.length) {
    const ages = unreviewed.map((source) => source.daysSinceCheck).filter((age): age is number => age != null);
    const newest = ages.length ? Math.min(...ages) : null;
    bits.push(`规则资料尚未经人工审核（${unreviewed.length} 条由程序收集，没有具名审核人${newest != null ? `，最近收集距今 ${newest} 天` : ''}）`);
  }
  if (stale.length) bits.push(`${stale.length} 条已超过 ${maxAgeDays} 天未核对`);
  if (invalid.length) bits.push(`${invalid.length} 条字段无法读取`);
  if (!bits.length) bits.push('没有找到任何合规规则资料');
  return `${COMPLIANCE_REVIEW_NOTICE}：${bits.join('；')}。AI 生成仍然可用，但不再引用这些资料，检查改为保守模式，发布前必须人工确认。`;
}

/** 来源地址可能写在 source_url、url，或 source 字符串 / { url } 里。空的不算可读。 */
export function readSourceUrl(record: object): string {
  const row = record as { source_url?: unknown; url?: unknown; source?: unknown };
  if (typeof row.source_url === 'string' && row.source_url.trim()) return row.source_url.trim();
  if (typeof row.url === 'string' && row.url.trim()) return row.url.trim();
  if (typeof row.source === 'string' && /^https?:\/\//i.test(row.source.trim())) return row.source.trim();
  if (row.source && typeof row.source === 'object') {
    const url = (row.source as { url?: unknown }).url;
    if (typeof url === 'string' && url.trim()) return url.trim();
  }
  return '';
}

export function readSourceName(record: object): string {
  const row = record as { source_name?: unknown; title?: unknown; name?: unknown; source?: unknown };
  if (typeof row.source_name === 'string' && row.source_name.trim()) return row.source_name.trim();
  if (typeof row.title === 'string' && row.title.trim()) return row.title.trim();
  if (typeof row.name === 'string' && row.name.trim()) return row.name.trim();
  if (row.source && typeof row.source === 'object') {
    const title = (row.source as { title?: unknown }).title;
    if (typeof title === 'string' && title.trim()) return title.trim();
  }
  return '';
}

/** 把 source 对象或 url 别名补成 source_url / source_name，避免字段在但读不出来。 */
export function normalizeComplianceSource<T extends object>(record: T): T & { source_url?: string; source_name?: string } {
  const source_url = readSourceUrl(record);
  const source_name = readSourceName(record);
  return {
    ...record,
    ...(source_url ? { source_url } : {}),
    ...(source_name ? { source_name } : {}),
  };
}

/** 字段本身读不出来时返回缺的名字。未复核、未发布不算字段损坏。 */
export function sourceFieldErrors(record: Partial<RagPolicySource> | null): string[] {
  if (!record) return ['record'];
  const errors: string[] = [];
  const url = readSourceUrl(record);
  if (!url) errors.push('source_url');
  else {
    try {
      const source = new URL(url);
      if (source.protocol !== 'https:' || !ALLOWED_ORIGINS.includes(source.origin) || source.username || source.password || source.hash) errors.push('source_url');
    } catch {
      errors.push('source_url');
    }
  }
  if (!readSourceName(record)) errors.push('source_name');
  if (!Number.isFinite(Date.parse(String(record.published_at ?? '')))) errors.push('published_at');
  if (!Number.isFinite(Date.parse(String(record.retrieved_at ?? '')))) errors.push('retrieved_at');
  if (typeof record.content !== 'string' || !record.content.trim()) errors.push('content');
  return errors;
}

@Injectable()
export class RagPolicyService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RagPolicyService.name);
  private reminderTimer?: NodeJS.Timeout;
  constructor(private readonly config: ConfigService) {}

  private directory() {
    return this.config.get<string>('RAG_POLICY_DIR') || path.join(process.cwd(), 'data', 'rag_cache');
  }

  private maxAgeDays() {
    const maxAgeDays = Number(this.config.get('RAG_MAX_AGE_DAYS') ?? 30);
    if (!Number.isInteger(maxAgeDays) || maxAgeDays < 1 || maxAgeDays > 365) throw new Error('RAG_MAX_AGE_DAYS 必须为 1 到 365 的整数');
    return maxAgeDays;
  }

  private async readAll(): Promise<Array<{ name: string; record: RagPolicySource | null }>> {
    let names: string[];
    try { names = (await fs.readdir(this.directory())).filter(name => name.endsWith('.json')); }
    catch { this.logger.warn(`RAG policy directory unavailable: ${this.directory()}`); return []; }
    const out: Array<{ name: string; record: RagPolicySource | null }> = [];
    for (const name of names.sort()) {
      try {
        const parsed = JSON.parse(await fs.readFile(path.join(this.directory(), name), 'utf8')) as unknown;
        const rows = parsed && typeof parsed === 'object' && Array.isArray((parsed as { sources?: unknown }).sources)
          ? (parsed as { sources: unknown[] }).sources
          : [parsed];
        // 一份文件里有多条来源时逐条展开。单条资料文件仍是一条。
        if (rows.length > 1 || (parsed && typeof parsed === 'object' && Array.isArray((parsed as { sources?: unknown }).sources))) {
          rows.forEach((row, index) => {
            if (!row || typeof row !== 'object' || Array.isArray(row)) out.push({ name: `${name}#${index}`, record: null });
            else out.push({ name: `${name}#${index}`, record: normalizeComplianceSource(row) as RagPolicySource });
          });
        } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          out.push({ name, record: normalizeComplianceSource(parsed) as RagPolicySource });
        } else {
          out.push({ name, record: null });
        }
      } catch { out.push({ name, record: null }); }
    }
    return out;
  }

  /** 来源本身是否合格（与时效无关）。 */
  private isWellFormed(record: RagPolicySource): boolean {
    try {
      const source = new URL(record.source_url);
      const published = Date.parse(record.published_at);
      const retrieved = Date.parse(record.retrieved_at);
      const stamped = typeof record.reviewed_by === 'string' ? record.reviewed_by.trim() : '';
      const ownerApproved = ownerApprovedSource(record);
      if (record.published === false && !ownerApproved) return false;
      if (policyRecordExpired(record) && !ownerApproved) return false;
      if (stamped && !humanReviewerName(stamped)) return false;
      const statusOk = ownerApproved || record.review_status === 'verified';
      return statusOk && record.jurisdiction === 'CN'
        && ['S', 'A'].includes(record.source_tier)
        && ALLOWED_ORIGINS.includes(source.origin)
        && !source.username && !source.password && !source.hash
        && Number.isFinite(published) && published <= retrieved
        && typeof record.id === 'string' && !!record.id.trim()
        && typeof record.source_name === 'string' && !!record.source_name.trim()
        && typeof record.content === 'string' && !!record.content.trim()
        && Array.isArray(record.platforms) && record.platforms.length > 0
        && record.platforms.every(value => typeof value === 'string' && !!value.trim())
        && Array.isArray(record.topics) && record.topics.length > 0
        && record.topics.every(value => typeof value === 'string' && !!value.trim());
    } catch {
      return false;
    }
  }

  async select(platforms: string[] = [], topic = ''): Promise<RagPolicySource[]> {
    const maxAgeDays = this.maxAgeDays();
    const now = Date.now();
    const normalizedPlatforms = new Set(platforms.map(value => value.toLowerCase()));
    const selected: RagPolicySource[] = [];
    const global = process.env.MARKET_REGION === 'global';
    for (const { name, record } of await this.readAll()) {
      if (!record) { this.logger.warn(`Ignored unreadable RAG source: ${name}`); continue; }
      // 国际版：现有资料全部是中国大陆（CN）法规的中文摘要，既不适用于海外受众，放进英文提示词还会让模型引用中文原文，
      // 触发 502 AI_LANGUAGE_MISMATCH（I-03）。国际版只引用非 CN 管辖区的英文来源；目前没有，则如实报「无已核验来源」。
      if (global && (record.jurisdiction === 'CN' || /[\u3400-\u9fff]/.test(String(record.content ?? '')))) continue;
      const checked = lastCheckedAt(record, now);
      const fieldErrors = sourceFieldErrors(record);
      const ownerApproved = ownerApprovedSource(record);
      const valid = !!checked && fieldErrors.length === 0 && this.isWellFormed(record) && (ownerApproved || now - checked.at <= maxAgeDays * DAY);
      if (!valid) {
        // 未复核但字段可读：不引用，也不说字段坏了。只有真的读不出地址、名称或日期才报字段不可读。
        if (fieldErrors.length) this.logger.warn(`Ignored unreadable compliance source fields (${fieldErrors.join(', ')}): ${name}`);
        else if (this.isWellFormed(record)) this.logger.warn(`Ignored stale or invalid RAG source: ${name}`);
        continue;
      }
      selected.push(record);
    }
    // 只在通过审核、时效与来源校验的资料里排序挑选（见 compliance-retrieval.ts）。
    void normalizedPlatforms;
    return rankPolicySources(selected, platforms, topic, { limit: 7 });
  }

  /** 每条资料的时效状态：给界面提示「合规规则资料需要人工复核」，也给运营提醒用。 */
  async freshnessReport(now = Date.now()): Promise<RagFreshnessReport> {
    const maxAgeDays = this.maxAgeDays();
    const sources: RagSourceStatus[] = (await this.readAll()).map(({ name, record }) => {
      const checked = record ? lastCheckedAt(record, now) : null;
      const sourceUrl = typeof record?.source_url === 'string' ? record.source_url : null;
      const publishedAt = typeof record?.published_at === 'string' ? record.published_at : null;
      if (!record || sourceFieldErrors(record).length > 0) {
        return { id: record?.id || name, name: record?.source_name || name, lastCheckedAt: null, checkedBy: 'retrieval' as const, daysSinceCheck: null, daysLeft: null, state: 'invalid' as const, sourceUrl, publishedAt };
      }
      if (!checked || !this.isWellFormed(record)) {
        return {
          id: record.id || name,
          name: record.source_name || name,
          lastCheckedAt: checked ? new Date(checked.at).toISOString() : null,
          checkedBy: checked?.by ?? 'retrieval',
          daysSinceCheck: checked ? Math.floor((now - checked.at) / DAY) : null,
          daysLeft: null,
          state: 'unreviewed' as const,
          sourceUrl,
          publishedAt,
        };
      }
      const daysSince = Math.floor((now - checked.at) / DAY);
      const daysLeft = maxAgeDays - daysSince;
      const expiredCampaign = policyRecordExpired(record, now);
      const state = expiredCampaign
        ? 'due_soon' as const
        : ownerApprovedSource(record)
          ? 'current' as const
          : now - checked.at > maxAgeDays * DAY ? 'stale' as const : daysLeft <= REVIEW_REMINDER_DAYS ? 'due_soon' as const : 'current' as const;
      return { id: record.id, name: record.source_name, lastCheckedAt: new Date(checked.at).toISOString(), checkedBy: checked.by, daysSinceCheck: daysSince, daysLeft, state, sourceUrl, publishedAt };
    });
    const current = sources.filter((s) => s.state === 'current' || s.state === 'due_soon').length;
    const needsReview = sources.length === 0 || sources.some((s) => s.state === 'stale' || s.state === 'invalid' || s.state === 'unreviewed');
    return {
      maxAgeDays,
      total: sources.length,
      current,
      needsReview,
      mode: needsReview ? 'conservative' : 'normal',
      generationAvailable: true,
      notice: freshnessNotice({ sources, maxAgeDays, total: sources.length }, process.env.MARKET_REGION === 'global'),
      userNotice: needsReview ? (process.env.MARKET_REGION === 'global' ? CONSERVATIVE_USER_NOTICE_EN : CONSERVATIVE_USER_NOTICE) : null,
      sources,
    };
  }

  /**
   * 给运营的提醒：服务启动时与之后每 24 小时检查一次。
   * 过期 / 无效 → error 日志「[合规资料复核提醒]」；距到期 ≤ 5 天 → warn 日志。
   * 目前没有运营后台，提醒落在服务日志里，由日志告警（或后续接入的钉钉 / 企业微信机器人）转给负责人。
   */
  async remindOperators(now = Date.now()): Promise<RagFreshnessReport> {
    const report = await this.freshnessReport(now);
    for (const source of report.sources) {
      if (source.state === 'stale') {
        this.logger.error(`[合规资料复核提醒] ${COMPLIANCE_REVIEW_NOTICE}：「${source.name}」上次核对于 ${source.lastCheckedAt?.slice(0, 10)}，已 ${source.daysSinceCheck} 天，超过 ${report.maxAgeDays} 天时效，线上已停止引用该资料，生成未停用。请对照原文复核后用 scripts/review_rag_source.py 登记复核人与日期。`);
      } else if (source.state === 'invalid') {
        this.logger.error(`[合规资料复核提醒] 「${source.name}」来源字段不完整或无法解析，线上未引用，请检查资料文件。`);
      } else if (source.state === 'unreviewed') {
        this.logger.warn(`[合规资料复核提醒] 「${source.name}」尚未人工复核，字段可以读取，线上不引用。`);
      } else if (source.state === 'due_soon') {
        this.logger.warn(`[合规资料复核提醒] 「${source.name}」还有 ${source.daysLeft} 天到期（上次核对 ${source.lastCheckedAt?.slice(0, 10)}），请安排复核。`);
      }
    }
    if (report.total === 0) this.logger.error(`[合规资料复核提醒] ${COMPLIANCE_REVIEW_NOTICE}：没有找到任何合规规则资料。`);
    return report;
  }

  async onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    await this.remindOperators().catch((error) => this.logger.error(`合规资料时效检查失败：${error instanceof Error ? error.message : error}`));
    this.reminderTimer = setInterval(() => { void this.remindOperators().catch(() => undefined); }, DAY);
    this.reminderTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.reminderTimer) clearInterval(this.reminderTimer);
  }

  buildContext(sources: RagPolicySource[]) {
    if (process.env.MARKET_REGION === 'global') {
      if (!sources.length) return '\n\nNo compliance source has passed the source, freshness and jurisdiction checks. Do not invent platform rules or citations, and do not claim the content passed a compliance review; produce a draft for human review only.';
      return `\n\nVerified compliance sources follow. Base compliance reminders only on them and add no facts they do not contain:\n${sources.map((source, index) => `[${index + 1}] ${source.source_name} (published: ${source.published_at}; retrieved: ${source.retrieved_at}${source.reviewed_at ? `; human review: ${source.reviewed_at}` : ''})\n${source.content}`).join('\n\n')}`;
    }
    if (!sources.length) return '\n\n当前没有通过来源、时效和适用范围校验的合规资料。不要编造平台规则、引用或宣称已通过合规审核；仅生成待人工核对的草稿。';
    return `\n\n以下为已启用的合规资料，只能据此形成合规提醒，不得编造资料中没有的事实：\n${sources.map((source, index) => `[${index + 1}] ${source.source_name}（发布：${source.published_at}；检索：${source.retrieved_at}${source.expiry_notice ? `；${source.expiry_notice}` : ''}${source.freshness_badge ? `；角标：${source.freshness_badge}` : ''}）\n${source.content}`).join('\n\n')}`;
  }
}
