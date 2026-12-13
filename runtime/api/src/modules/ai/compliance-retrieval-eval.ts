/**
 * 合规资料检索评测：旧选法（legacySelect）与新选法（rankPolicySources）对照。
 * 离线、确定性、不调用模型、不联网。评测只看「选得准不准」，不看资料是否已审核
 * （线上是否可引用仍由 RagPolicyService 的审核与时效校验决定）。
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { legacySelect, rankPolicySources, RankableSource } from './compliance-retrieval';

export interface RetrievalCase { id: string; topic: string; platforms: string[]; expect: string[]; forbid: string[] }
export interface RetrievalMetrics { cases: number; recall: number; full_hit_rate: number; forbidden_rate: number; pass_rate: number; failures: { id: string; missing: string[]; forbidden: string[] }[] }

export function loadCases(file: string): RetrievalCase[] {
  return readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => JSON.parse(l));
}

export function loadRecords(dir: string): RankableSource[] {
  return readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')));
}

export function scoreRetrieval(select: (records: RankableSource[], platforms: string[], topic: string) => RankableSource[], cases: RetrievalCase[], records: RankableSource[]): RetrievalMetrics {
  let expected = 0; let hit = 0; let full = 0; let forbidCases = 0; let pass = 0;
  const failures: RetrievalMetrics['failures'] = [];
  for (const c of cases) {
    const got = new Set(select(records, c.platforms, c.topic).map((r) => r.id));
    const missing = c.expect.filter((id) => !got.has(id));
    const forbidden = c.forbid.filter((id) => got.has(id));
    expected += c.expect.length; hit += c.expect.length - missing.length;
    if (!missing.length) full += 1;
    if (forbidden.length) forbidCases += 1;
    if (!missing.length && !forbidden.length) pass += 1; else failures.push({ id: c.id, missing, forbidden });
  }
  const r = (x: number) => Number(x.toFixed(4));
  return { cases: cases.length, recall: r(expected ? hit / expected : 1), full_hit_rate: r(full / (cases.length || 1)), forbidden_rate: r(forbidCases / (cases.length || 1)), pass_rate: r(pass / (cases.length || 1)), failures };
}

export function compare(root = join(__dirname, '../../..')) {
  const cases = loadCases(join(root, 'data/eval/compliance_retrieval_zh.jsonl'));
  const records = loadRecords(join(root, 'data/rag_cache'));
  return {
    records: records.length,
    before: scoreRetrieval(legacySelect, cases, records),
    after: scoreRetrieval((rs, p, t) => rankPolicySources(rs, p, t, { limit: 7 }), cases, records),
  };
}

if (require.main === module) {
  console.log(JSON.stringify(compare(), null, 2));
}
