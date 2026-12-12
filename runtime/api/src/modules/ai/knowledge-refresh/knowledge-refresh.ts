/**
 * 知识持续改进（国内版分发侠）：定期抓取白名单来源 → 发现变化 → 生成候选 → 自动跑检索评测 → 进入「待审核」队列。
 * 绝不自动改线上资料：只有具名人工审核人调用 approve，才把候选写回 data/rag_cache。
 * 默认关闭：KNOWLEDGE_REFRESH_ENABLED=1 才运行；周期 KNOWLEDGE_REFRESH_CRON（默认每周一 04:00，Asia/Shanghai）。
 */
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { humanReviewerName } from '../compliance/compliance-rule.record';
import { scanInjection } from '../../growth/self-improve/sources';
import { loadCases, loadRecords, scoreRetrieval } from '../compliance-retrieval-eval';
import { rankPolicySources, RankableSource } from '../compliance-retrieval';

export const DEFAULT_REFRESH_CRON = '0 4 * * 1';
export const REFRESH_TIMEZONE = 'Asia/Shanghai';
const ON = ['1', 'true', 'yes', 'on'];
export const refreshEnabled = (env: NodeJS.ProcessEnv = process.env) => ON.includes(String(env.KNOWLEDGE_REFRESH_ENABLED ?? '0').trim().toLowerCase());
export function refreshCron(env: NodeJS.ProcessEnv = process.env): string {
  const value = String(env.KNOWLEDGE_REFRESH_CRON ?? '').trim();
  return /^(\S+\s+){4}\S+$/.test(value) ? value : DEFAULT_REFRESH_CRON;
}

export type WatchKind = 'official_page' | 'github_repo' | 'hf_model';
export interface WatchSource { id: string; kind: WatchKind; url: string; title: string; target_record?: string; note?: string }
export interface Watchlist { allowed_hosts: string[]; sources: WatchSource[] }
export interface RefreshState { baselines: Record<string, { hash: string; checked_at: string }> }
export type CandidateStatus = '待审核' | '已通过' | '已驳回';
export interface RefreshCandidate {
  id: string; source_id: string; kind: WatchKind; title: string; url: string; target_record: string | null;
  fetched_at: string; content_hash: string; previous_hash: string | null; excerpt: string; injection: string[];
  eval: { before_pass_rate: number; after_pass_rate: number; decision: 'keep' | 'reject'; why: string };
  review_status: CandidateStatus; visible: false; reviewed_by: string | null; reviewed_at: string | null; review_note: string | null;
}
export interface Queue { candidates: RefreshCandidate[] }
export type FetchText = (url: string) => Promise<string>;

export class RefreshError extends Error {}

export function hostAllowed(url: string, hosts: string[]): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch { return false; }
}

/** GitHub / HF 只取元数据里会变的字段，避免页面噪声误报。官方页面取正文文本。 */
export function fingerprint(kind: WatchKind, body: string): string {
  if (kind === 'github_repo' || kind === 'hf_model') {
    try {
      const j = JSON.parse(body);
      const keep = kind === 'github_repo' ? { pushed_at: j.pushed_at, license: j.license?.spdx_id ?? null, default_branch: j.default_branch } : { lastModified: j.lastModified, sha: j.sha, license: j.cardData?.license ?? null };
      return JSON.stringify(keep);
    } catch { return body; }
  }
  return body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface RefreshDeps { fetchText: FetchText; now?: Date; ragDir: string; casesFile: string }

/** 候选对检索评测的影响：把候选目标资料的时间戳换成本次抓取（内容不改）后重跑评测，不得退步。 */
export function evaluateCandidate(records: RankableSource[], casesFile: string, target: string | null) {
  const cases = loadCases(casesFile);
  const select = (rs: RankableSource[], p: string[], t: string) => rankPolicySources(rs, p, t, { limit: 7 });
  const before = scoreRetrieval(select, cases, records).pass_rate;
  const after = scoreRetrieval(select, cases, records.map((r) => (r.id === target ? { ...r } : r))).pass_rate;
  const decision: 'keep' | 'reject' = after >= before ? 'keep' : 'reject';
  return { before_pass_rate: before, after_pass_rate: after, decision, why: decision === 'keep' ? '检索评测未退步' : '检索评测退步' };
}

export async function runRefresh(watchlist: Watchlist, state: RefreshState, queue: Queue, deps: RefreshDeps) {
  const now = (deps.now ?? new Date()).toISOString();
  const created: RefreshCandidate[] = [];
  const skipped: { id: string; reason: string }[] = [];
  const records = loadRecords(deps.ragDir);
  for (const source of watchlist.sources) {
    if (!hostAllowed(source.url, watchlist.allowed_hosts)) { skipped.push({ id: source.id, reason: 'host_not_whitelisted' }); continue; }
    let body: string;
    try { body = await deps.fetchText(source.url); } catch (e) { skipped.push({ id: source.id, reason: 'fetch_failed:' + String((e as Error)?.message ?? e).slice(0, 60) }); continue; }
    const text = fingerprint(source.kind, body);
    const hash = createHash('sha256').update(text).digest('hex');
    const prev = state.baselines[source.id]?.hash ?? null;
    state.baselines[source.id] = { hash, checked_at: now };
    if (prev === hash) continue;
    const id = source.id + '@' + hash.slice(0, 12);
    if (queue.candidates.some((c) => c.id === id)) continue;
    const injection = scanInjection(text);
    const candidate: RefreshCandidate = {
      id, source_id: source.id, kind: source.kind, title: source.title, url: source.url, target_record: source.target_record ?? null,
      fetched_at: now, content_hash: hash, previous_hash: prev, excerpt: text.slice(0, 600), injection,
      eval: injection.length ? { before_pass_rate: 0, after_pass_rate: 0, decision: 'reject', why: '疑似提示词注入，未评测' } : evaluateCandidate(records, deps.casesFile, source.target_record ?? null),
      review_status: '待审核', visible: false, reviewed_by: null, reviewed_at: null, review_note: null,
    };
    queue.candidates.push(candidate);
    created.push(candidate);
  }
  return { created, skipped, state, queue };
}

/** 人工审核通过：必须具名（机器名不算），评测为 keep，且注入扫描为空。官方页面候选写回目标资料；GitHub/HF 只登记（供升级模型或技能时参考）。 */
export function approveCandidate(queue: Queue, id: string, reviewer: string, ragDir: string, opts: { content?: string; note?: string; now?: Date } = {}) {
  const name = humanReviewerName(reviewer);
  if (!name) throw new RefreshError('审核人必须是具名的人工审核人');
  const c = queue.candidates.find((x) => x.id === id);
  if (!c) throw new RefreshError('候选不存在');
  if (c.review_status !== '待审核') throw new RefreshError('候选已处理');
  if (c.eval.decision !== 'keep' || c.injection.length) throw new RefreshError('评测未通过或疑似注入，不能通过');
  const at = (opts.now ?? new Date()).toISOString();
  if (c.kind === 'official_page' && c.target_record) {
    const file = join(ragDir, c.target_record.replace(/[^A-Za-z0-9._-]/g, '') + '.json');
    if (!existsSync(file)) throw new RefreshError('目标资料文件不存在');
    const record = JSON.parse(readFileSync(file, 'utf8'));
    if (opts.content !== undefined) {
      if (!String(opts.content).trim()) throw new RefreshError('摘录不能为空');
      record.content = String(opts.content).trim();
      record.excerpt = record.content;
      record.content_hash = createHash('sha256').update(record.content).digest('hex');
    }
    Object.assign(record, { retrieved_at: c.fetched_at, reviewed_by: name, reviewer: name, reviewed_at: at, review_status: 'verified', published: true, source_page_hash: c.content_hash });
    writeFileSync(file, JSON.stringify(record, null, 2) + '\n');
  }
  Object.assign(c, { review_status: '已通过' as CandidateStatus, reviewed_by: name, reviewed_at: at, review_note: opts.note ?? null });
  return c;
}

export function rejectCandidate(queue: Queue, id: string, reviewer: string, note = '', now = new Date()) {
  const name = humanReviewerName(reviewer);
  if (!name) throw new RefreshError('审核人必须是具名的人工审核人');
  const c = queue.candidates.find((x) => x.id === id);
  if (!c) throw new RefreshError('候选不存在');
  if (c.review_status !== '待审核') throw new RefreshError('候选已处理');
  Object.assign(c, { review_status: '已驳回' as CandidateStatus, reviewed_by: name, reviewed_at: now.toISOString(), review_note: note || null });
  return c;
}

export class RefreshStore {
  constructor(private dir: string) {}
  private file(name: string) { return join(this.dir, name); }
  private load<T>(name: string, fallback: T): T { try { return JSON.parse(readFileSync(this.file(name), 'utf8')); } catch { return fallback; } }
  private save(name: string, value: unknown) { mkdirSync(this.dir, { recursive: true }); writeFileSync(this.file(name), JSON.stringify(value, null, 2) + '\n'); }
  state(): RefreshState { return this.load('state.json', { baselines: {} }); }
  queue(): Queue { return this.load('queue.json', { candidates: [] }); }
  saveState(s: RefreshState) { this.save('state.json', s); }
  saveQueue(q: Queue) { this.save('queue.json', q); }
}
