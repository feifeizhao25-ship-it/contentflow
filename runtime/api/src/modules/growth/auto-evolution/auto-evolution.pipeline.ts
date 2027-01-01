import { createHash } from 'crypto';
import { scanInjection } from '../self-improve/sources';

export const LOCKED_SKILL_IDS = [
  'cn-growth-compliance-gate',
  'publish-gate',
  'pricing',
  'legal',
  'safety',
] as const;

export const LOCKED_TOPICS = ['安全拦截', '法务', '定价', '套餐权益', '备案'];

export interface CollectedSource {
  id: string;
  url: string;
  text: string;
  hash: string;
}

export function collectWhitelist(records: Array<{ id?: string; source_url?: string; content?: string }>): CollectedSource[] {
  const seen = new Set<string>();
  const out: CollectedSource[] = [];
  for (const rec of records) {
    const url = String(rec.source_url ?? '');
    if (!url.startsWith('https://')) continue;
    const text = String(rec.content ?? '').trim();
    if (!text || scanInjection(text).length) continue;
    const hash = createHash('sha256').update(text, 'utf8').digest('hex');
    if (seen.has(hash)) continue;
    seen.add(hash);
    out.push({ id: String(rec.id ?? hash.slice(0, 12)), url, text, hash });
  }
  return out;
}

export function clusterLowScoreLogs(logs: Array<{ score?: number; text?: string; phone?: string }>): string[] {
  return logs
    .filter((item) => Number(item.score ?? 1) < 0.4)
    .map((item) => String(item.text ?? '').replace(/1\d{10}/g, '[手机号]').replace(String(item.phone ?? ''), '[手机号]').trim())
    .filter(Boolean);
}

export function semanticChunks(text: string, size = 180): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts: string[] = [];
  for (let i = 0; i < clean.length; i += size) parts.push(clean.slice(i, i + size));
  return parts;
}

export function touchesLockedRules(text: string, skillId?: string): boolean {
  if (skillId && (LOCKED_SKILL_IDS as readonly string[]).includes(skillId)) return true;
  return LOCKED_TOPICS.some((topic) => text.includes(topic));
}

export function skillMinDiff(before: string, after: string): string {
  if (before === after) return '';
  return `--- 当前\n+++ 草案\n@@\n-${before.slice(0, 240)}\n+${after.slice(0, 240)}\n`;
}

export function offlineEval(draft: { body: string; kind: 'rag' | 'skill' }): { passed: boolean; reason: string } {
  if (!draft.body.trim()) return { passed: false, reason: '草案为空' };
  if (scanInjection(draft.body).length) return { passed: false, reason: '命中提示词注入' };
  if (/全自动发布|去掉AI标识|稳赚|根治/.test(draft.body)) return { passed: false, reason: '合规回归未通过' };
  if (draft.kind === 'rag' && draft.body.length < 12) return { passed: false, reason: '切片过短' };
  return { passed: true, reason: '离线评测通过，仍须人工审核' };
}
