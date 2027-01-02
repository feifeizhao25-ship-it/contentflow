import { Injectable } from '@nestjs/common';
import { CagHotCacheService } from './cag-cache.service';

export interface RagDocument {
  id: string;
  title: string;
  text: string;
  source_org?: string;
  doc_no?: string;
  review_status?: string;
  platform?: string;
}

export interface RankedRagDocument extends RagDocument {
  score: number;
}

const RRF_K = 60;
const PENDING_STATUSES = new Set(['pending_review', '待审核', 'draft', 'rejected', 'pending']);
const AUTHORITY_MARKERS: Array<[string, number]> = [
  ['网信办', 0.24],
  ['GB 45438-2025', 0.28],
  ['市场监管总局', 0.22],
  ['广告法', 0.20],
  ['微信官方', 0.16],
  ['小红书官方', 0.16],
  ['抖音官方', 0.16],
  ['B站官方', 0.16],
];
const DOC_NO_RE = /(?:GB(?:\/T)?\s*\d+(?:-\d{4})?|网信[\u4e00-\u9fff]+〔\d{4}〕\d+号)/gi;

export function chineseBigrams(text: string): string[] {
  const tokens: string[] = [];
  const segments = (text || '').toLowerCase().match(/[\u4e00-\u9fff]+|[a-z0-9_/.-]+/g) || [];
  for (const seg of segments) {
    if (/^[\u4e00-\u9fff]+$/.test(seg)) {
      if (seg.length === 1) tokens.push(seg);
      else for (let i = 0; i < seg.length - 1; i++) tokens.push(seg.slice(i, i + 2));
    } else {
      tokens.push(seg);
    }
  }
  return tokens;
}

export function isApprovedDoc(doc: RagDocument, includePending = false): boolean {
  if (includePending) return true;
  const st = (doc.review_status || '').trim().toLowerCase();
  if (!st) return true;
  if (PENDING_STATUSES.has(st)) return false;
  return st === 'approved' || st === '已审核' || st === 'published';
}

export function bigramBm25Scores(query: string, docs: RagDocument[], k1 = 1.5, b = 0.75): Array<[number, number]> {
  const qTokens = chineseBigrams(query);
  if (!qTokens.length || !docs.length) return [];
  const corpus = docs.map((d) => chineseBigrams(`${d.title} ${d.source_org || ''} ${d.doc_no || ''} ${d.text}`));
  const avgDl = corpus.reduce((acc, d) => acc + d.length, 0) / Math.max(1, corpus.length);
  const df = new Map<string, number>();
  for (const d of corpus) {
    for (const tok of new Set(d)) df.set(tok, (df.get(tok) || 0) + 1);
  }
  const scored: Array<[number, number]> = [];
  for (let i = 0; i < corpus.length; i++) {
    const docTokens = corpus[i];
    if (!docTokens.length) continue;
    const tf = new Map<string, number>();
    for (const tok of docTokens) tf.set(tok, (tf.get(tok) || 0) + 1);
    let total = 0;
    for (const tok of qTokens) {
      const freq = tf.get(tok) || 0;
      if (!freq) continue;
      const docFreq = df.get(tok) || 0;
      const idf = Math.log(1 + (corpus.length - docFreq + 0.5) / (docFreq + 0.5));
      total += (idf * (freq * (k1 + 1))) / (freq + k1 * (1 - b + (b * docTokens.length) / Math.max(1, avgDl)));
    }
    if (total > 0) scored.push([i, total]);
  }
  scored.sort((a, bPair) => bPair[1] - a[1]);
  return scored;
}

export function rrfFuse(rankings: Array<Array<[number, number]>>, k = RRF_K): Array<[number, number]> {
  const map = new Map<number, number>();
  for (const ranking of rankings) {
    ranking.forEach(([idx], i) => {
      map.set(idx, (map.get(idx) || 0) + 1 / (k + i + 1));
    });
  }
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
}

@Injectable()
export class HybridRagService {
  constructor(private readonly cagCache: CagHotCacheService) {}

  rankDocuments(
    query: string,
    docs: RagDocument[],
    options?: {
      semanticScores?: Array<[number, number]>;
      includePending?: boolean;
      topK?: number;
      useCache?: boolean;
    },
  ): { results: RankedRagDocument[]; source: 'hybrid' | 'cag_cache' } {
    const includePending = options?.includePending ?? false;
    const topK = Math.max(1, options?.topK ?? 5);
    const useCache = options?.useCache ?? true;
    const cacheKey = CagHotCacheService.normalizeKey(`${query}|pending=${includePending}|k=${topK}|n=${docs.length}`);
    if (useCache) {
      const cached = this.cagCache.get<RankedRagDocument[]>(cacheKey);
      if (cached) return { results: cached.map((x) => ({ ...x })), source: 'cag_cache' };
    }

    const lexical = bigramBm25Scores(query, docs);
    const rankings: Array<Array<[number, number]>> = [lexical];
    if (options?.semanticScores?.length) rankings.push(options.semanticScores);
    const fused = rrfFuse(rankings, RRF_K);

    const qDocs = new Set((query.match(DOC_NO_RE) || []).map((s) => s.toUpperCase()));
    const reranked: RankedRagDocument[] = [];
    for (const [idx, baseScore] of fused) {
      const doc = docs[idx];
      if (!doc || !isApprovedDoc(doc, includePending)) continue;
      const blob = `${doc.title} ${doc.source_org || ''} ${doc.doc_no || ''} ${doc.text}`;
      let bonus = 0;
      for (const [marker, weight] of AUTHORITY_MARKERS) {
        if (blob.includes(marker)) {
          bonus += weight;
          break;
        }
      }
      if (qDocs.size > 0) {
        const hitDocs = (blob.match(DOC_NO_RE) || []).map((s) => s.toUpperCase());
        if (hitDocs.some((d) => qDocs.has(d))) bonus += 0.3;
      }
      reranked.push({ ...doc, score: Number((baseScore + bonus).toFixed(4)) });
    }
    reranked.sort((a, b) => b.score - a.score);
    const sliced = reranked.slice(0, topK);
    if (useCache) this.cagCache.set(cacheKey, sliced.map((x) => ({ ...x })));
    return { results: sliced, source: 'hybrid' };
  }
}
