import { embedWithFallback, EmbedEnv, localSemanticEmbed, resolveRemoteFetch } from './embedder';
import { rerankWithFallback, RerankEnv } from './reranker';
import { usableSources } from './policy';
import { checkCitationEntities } from './citation-entities';
import { Citation, GrowthSource } from './types';
import { minCoverage, queryCoverage } from './coverage';
import { BM25Index } from '../../library/bm25';

function cosine(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / Math.sqrt(na * nb);
}

import { mt as marketNote } from '../../../common/i18n/market-text';

export interface RetrieveOptions {
  tenantId?: string | null;
  limit?: number;
  now?: Date;
  env?: EmbedEnv & RerankEnv;
  fetchImpl?: typeof fetch;
  draft?: string;
  minCoverage?: number;
}

export interface RetrieveResult {
  citations: Citation[];
  embedder: string;
  reranker: string;
  fallback: boolean;
  refused: boolean;
  note: string;
  answer: string;
}

export const CITATION_OMISSION_MARK = '「来源未包含此内容」';

export interface PresentedAnswer {
  text: string;
  missing: string[];
  supported: boolean;
}

export function presentCitedAnswer(answer: string, citedTexts: string[]): PresentedAnswer {
  const raw = answer ?? '';
  const mark = marketNote(CITATION_OMISSION_MARK, 'The cited text does not contain this content');
  const check = checkCitationEntities(raw, citedTexts);
  if (check.ok) return { text: raw, missing: [], supported: raw.trim().length > 0 };
  const marked = raw
    .split(/(?<=[。！？\n])/)
    .map((part) => {
      if (!part) return part;
      if (checkCitationEntities(part, citedTexts).ok) return part;
      return part.endsWith('\n') ? `${mark}\n` : mark;
    })
    .join('')
    .replace(new RegExp(`(?:${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?)+`, 'g'), mark);
  const supported = marked.split(mark).join('').trim().length > 0;
  return { text: marked, missing: check.missing, supported };
}

function visible(source: GrowthSource, tenantId?: string | null): boolean {
  if (!source.tenant_id) return true;
  return Boolean(tenantId) && source.tenant_id === tenantId;
}

const QUERY_REWRITE: Array<[RegExp, string]> = [
  [/AI标识|人工智能标识|生成标识/, '人工智能生成合成内容标识 显式标识 隐式标识'],
  [/广告法|软文|未标广告/, '互联网广告 可识别 标明广告'],
  [/多平台|一稿多发|同质化/, '多渠道分发 同质化内容 按平台改写'],
  [/虚假人设|假扮/, '清朗 虚假人设 仿冒人物'],
  [/小红书|种草笔记|爆款图文/, '小红书 爆款图文 封面 人工确认'],
  [/抖音|黄金3秒|黄金三秒|口播/, '抖音 黄金三秒 口播 前三秒'],
  [/公众号|深度长文/, '微信公众号 深度长文 人工确认'],
  [/B站|哔哩哔哩|知识区/, '哔哩哔哩 知识区 长视频 标明来源'],
  [/视频号|私域/, '微信视频号 私域引流 合规引导'],
  [/快手|老铁/, '快手 老铁 高转化 口播'],
  [/知乎|专业回答/, '知乎 专业回答 出处'],
  [/防搬运|差异化改写|去重/, '多平台 防搬运 差异化改写 同质化'],
];

export function rewriteQuery(query: string): string {
  let next = String(query ?? '').trim();
  for (const [pattern, extra] of QUERY_REWRITE) {
    if (pattern.test(next) && !next.includes(extra)) next = `${next} ${extra}`;
  }
  return next;
}

export function rrfFuse(rankLists: number[][], k = 60): number[] {
  const scores = new Array(rankLists[0]?.length ?? 0).fill(0);
  for (const ranks of rankLists) {
    ranks.forEach((docIndex, rank) => {
      scores[docIndex] += 1 / (k + rank + 1);
    });
  }
  return scores;
}

function rankOrder(scores: number[]): number[] {
  return scores.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score).map((item) => item.index);
}

export function splitSentences(text: string): string[] {
  return String(text ?? '')
    .split(/(?<=[。！？\n])/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function freshnessOf(source: GrowthSource, now: Date): Citation['freshness'] {
  const expires = Date.parse(source.expires_at);
  if (Number.isFinite(expires) && expires <= now.getTime()) return 'expired_campaign';
  return 'current';
}

export async function retrieve(query: string, sources: GrowthSource[], options: RetrieveOptions = {}): Promise<RetrieveResult> {
  const now = options.now ?? new Date();
  const pool = usableSources(sources, now).filter((source) => visible(source, options.tenantId));
  const refusal = marketNote('没有可用资料，不能下结论', 'No source is available, so no conclusion can be drawn');
  if (!pool.length) {
    return {
      citations: [],
      embedder: 'local-ngram',
      reranker: 'local-overlap',
      fallback: false,
      refused: true,
      note: refusal,
      answer: refusal,
    };
  }
  const rewritten = rewriteQuery(query);
  const remoteFetch = resolveRemoteFetch(options.fetchImpl);
  const embedded = await embedWithFallback(rewritten, options.env, remoteFetch);
  let queryVector = embedded.fallback || embedded.embedder === 'local-ngram' || embedded.embedder === 'local-hash'
    ? localSemanticEmbed(rewritten)
    : embedded.vector;
  let sourceVectors: number[][] = pool.map((source) => localSemanticEmbed(`${source.title}\n${source.text}`));
  let denseEmbedder: string = embedded.embedder === 'local-hash' ? 'local-ngram' : embedded.embedder;
  if (embedded.embedder !== 'local-ngram' && embedded.embedder !== 'local-hash' && !embedded.fallback) {
    const remote = await Promise.all(pool.map((source) => embedWithFallback(`${source.title}\n${source.text}`, options.env, remoteFetch)));
    if (remote.every((item) => item.embedder === embedded.embedder && !item.fallback && item.vector.length === embedded.vector.length)) {
      sourceVectors = remote.map((item) => item.vector);
      denseEmbedder = embedded.embedder;
    } else {
      queryVector = localSemanticEmbed(rewritten);
      denseEmbedder = 'local-ngram';
    }
  }
  const denseScores = pool.map((_, index) => cosine(queryVector, sourceVectors[index]));
  const bm25 = new BM25Index(pool.map((source) => ({ heading: source.title, content: source.text })), 'cn');
  const bm25Hits = bm25.query(rewritten, pool.length);
  const bm25Scores = pool.map(() => 0);
  for (const hit of bm25Hits) bm25Scores[hit.index] = hit.score;
  const fused = rrfFuse([rankOrder(bm25Scores), rankOrder(denseScores)]);
  const preRank = fused
    .map((score, index) => ({ index, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(12, pool.length));
  const candidates = preRank.map((item) => pool[item.index]);
  const reranked = await rerankWithFallback(rewritten, candidates.map((source) => source.text), options.env, remoteFetch);
  const floor = options.minCoverage ?? minCoverage();
  const ranked = candidates
    .map((source, index) => {
      const expired = freshnessOf(source, now) === 'expired_campaign';
      const base = (preRank[index]?.score ?? 0) + (reranked.scores[index] ?? 0);
      return { source, score: expired ? base * 0.72 : base };
    })
    .filter((item) => floor <= 0 || queryCoverage(query, `${item.source.title}\n${item.source.text}`) >= floor)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit ?? 3);
  const combined: Citation[] = ranked.map((item) => {
    const sentences = splitSentences(item.source.text).slice(0, 4).map((sentence) => ({
      sentence,
      source_id: item.source.source_id,
      url: item.source.url,
      title: item.source.title,
    }));
    return {
      source_id: item.source.source_id,
      url: item.source.url,
      title: item.source.title,
      excerpt: sentences[0]?.sentence ?? item.source.text.slice(0, 80),
      score: Number(item.score.toFixed(4)),
      clause: item.source.title,
      freshness: freshnessOf(item.source, now),
      badge: freshnessOf(item.source, now) === 'expired_campaign' ? '已过专项期' : '现行有效',
      sentences,
    };
  });
  const citedTexts = ranked.map((item) => item.source.text);
  const draft = options.draft === undefined ? citedTexts.join('\n') : options.draft;
  const presented = combined.length ? presentCitedAnswer(draft, citedTexts) : { text: refusal, missing: [] as string[], supported: false };
  const citedNote = marketNote('引用仅包含本次检索到的来源', 'Citations include only the sources retrieved for this request');
  const omittedNote = marketNote(CITATION_OMISSION_MARK, 'The cited text does not contain this content');
  return {
    citations: combined,
    embedder: denseEmbedder,
    reranker: reranked.reranker,
    fallback: embedded.fallback || reranked.fallback || denseEmbedder !== embedded.embedder,
    refused: combined.length === 0,
    note: combined.length ? (presented.supported ? citedNote : omittedNote) : refusal,
    answer: combined.length ? presented.text : refusal,
  };
}
