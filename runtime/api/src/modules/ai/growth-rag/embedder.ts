import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import { bailianApiKey, FENFAXIA_DASHSCOPE_EMBED, FENFAXIA_MODELS } from '../domestic-model-router';
import { tokenize } from '../../library/bm25';
import { segmentChinese } from '../../library/zh-segment';
import { TextEmbedder } from './types';

export const EMBED_DIM = 32;
export const LOCAL_SEMANTIC_DIM = 256;

/** 兼容旧测试：字符二元组哈希，32 维。 */
export function localHashEmbed(text: string): number[] {
  const vec = new Array<number>(EMBED_DIM).fill(0);
  const value = text.toLowerCase();
  const grams = value.length === 0 ? [''] : value.length === 1 ? [value] : Array.from({ length: value.length - 1 }, (_, i) => value.slice(i, i + 2));
  for (const gram of grams) {
    let hash = 2166136261;
    for (const ch of gram) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    vec[Math.abs(hash) % EMBED_DIM] += 1;
  }
  const norm = Math.sqrt(vec.reduce((sum, item) => sum + item * item, 0)) || 1;
  return vec.map((item) => item / norm);
}

function addHashed(vec: number[], gram: string, weight: number) {
  let hash = 2166136261;
  for (const ch of gram) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const idx = Math.abs(hash) % vec.length;
  const sign = hash & 1 ? 1 : -1;
  vec[idx] += sign * weight;
}

/** 无外部密钥时的确定性中文分词 + n-gram 语义向量，主检索不用 32 维字符哈希。 */
export function localSemanticEmbed(text: string): number[] {
  const vec = new Array<number>(LOCAL_SEMANTIC_DIM).fill(0);
  const tokens = tokenize(text, 'cn');
  const words = segmentChinese(text).filter((item) => item.length >= 2);
  const grams = tokens.length ? tokens : [''];
  const tf = new Map<string, number>();
  for (const gram of grams) tf.set(gram, (tf.get(gram) ?? 0) + 1);
  for (const word of words) tf.set(`w:${word}`, (tf.get(`w:${word}`) ?? 0) + 1);
  for (const [gram, count] of tf) {
    addHashed(vec, gram, 1 + Math.log(count));
  }
  const chars = text.replace(/\s+/g, '');
  for (let i = 0; i < chars.length - 2; i += 1) {
    addHashed(vec, chars.slice(i, i + 3), 0.35);
  }
  const norm = Math.sqrt(vec.reduce((sum, item) => sum + item * item, 0)) || 1;
  return vec.map((item) => item / norm);
}

export class LocalHashEmbedder implements TextEmbedder {
  id = 'local-hash' as const;
  async embed(text: string): Promise<number[]> {
    return localSemanticEmbed(text);
  }
}

export interface EmbedResult {
  vector: number[];
  embedder: 'local-hash' | 'local-ngram' | 'bge-m3' | 'text-embedding-v4' | 'qwen3-embedding';
  fallback: boolean;
}

export interface EmbedEnv {
  GROWTH_EMBEDDING_PROVIDER?: string;
  GROWTH_EMBEDDING_URL?: string;
  FENFAXIA_DASHSCOPE_API_KEY?: string;
  DASHSCOPE_API_KEY?: string;
  QWEN_API_KEY?: string;
  GROWTH_EMBED_CACHE_DIR?: string;
}

function cachePath(env: EmbedEnv): string {
  return join(env.GROWTH_EMBED_CACHE_DIR || join(process.cwd(), 'data', 'evolution'), 'embed_cache.json');
}

function readCache(env: EmbedEnv): Record<string, number[]> {
  const file = cachePath(env);
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, number[]>;
  } catch {
    return {};
  }
}

function writeCache(env: EmbedEnv, cache: Record<string, number[]>) {
  const file = cachePath(env);
  mkdirSync(join(file, '..'), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(cache), 'utf8');
  renameSync(tmp, file);
}

function cacheKey(provider: string, text: string): string {
  return createHash('sha256').update(`${provider}\n${text}`, 'utf8').digest('hex');
}

function localFallback(): EmbedResult {
  return { vector: localSemanticEmbed(''), embedder: 'local-ngram', fallback: true };
}

/** 单测环境不发起真实外网请求；调用方显式传入 fetchImpl 时仍可用 mock。 */
export function resolveRemoteFetch(fetchImpl?: typeof fetch): typeof fetch | undefined {
  if (fetchImpl) return fetchImpl;
  if (process.env.NODE_ENV === 'test') return undefined;
  return typeof fetch === 'function' ? fetch : undefined;
}

/**
 * 优先国产 Qwen3-Embedding / 百炼向量，其次 bge-m3。
 * 无密钥时使用确定性中文 n-gram 语义向量，不访问外网。
 */
export async function embedWithFallback(
  text: string,
  env: EmbedEnv = process.env,
  fetchImpl?: typeof fetch,
): Promise<EmbedResult> {
  const local = (): EmbedResult => ({ vector: localSemanticEmbed(text), embedder: 'local-ngram', fallback: true });
  const key = bailianApiKey(env);
  const provider = env.GROWTH_EMBEDDING_PROVIDER;
  const remoteFetch = resolveRemoteFetch(fetchImpl);
  const cached = process.env.NODE_ENV === 'test' ? {} : readCache(env);
  if (provider !== 'bge-m3' && (provider === 'qwen3-embedding' || provider === 'text-embedding-v4' || key)) {
    if (!key || !remoteFetch) return { vector: localSemanticEmbed(text), embedder: 'local-ngram', fallback: Boolean(key) || provider === 'qwen3-embedding' || provider === 'text-embedding-v4' };
    const model = provider === 'qwen3-embedding' ? 'qwen3-embedding' : FENFAXIA_MODELS.embed;
    const hit = cached[cacheKey(model, text)];
    if (hit?.length) return { vector: hit, embedder: provider === 'qwen3-embedding' ? 'qwen3-embedding' : 'text-embedding-v4', fallback: false };
    try {
      const response = await remoteFetch(FENFAXIA_DASHSCOPE_EMBED, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, input: text }),
      });
      if (!response.ok) throw new Error('embedder http');
      const payload = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
      const embedding = payload.data?.[0]?.embedding;
      if (!embedding?.length) throw new Error('embedder empty');
      if (process.env.NODE_ENV !== 'test') {
        cached[cacheKey(model, text)] = embedding;
        writeCache(env, cached);
      }
      return { vector: embedding, embedder: provider === 'qwen3-embedding' ? 'qwen3-embedding' : 'text-embedding-v4', fallback: false };
    } catch {
      return local();
    }
  }
  const wantBge = provider === 'bge-m3';
  if (!wantBge || !env.GROWTH_EMBEDDING_URL || !remoteFetch) {
    return { vector: localSemanticEmbed(text), embedder: 'local-ngram', fallback: wantBge };
  }
  try {
    const response = await remoteFetch(env.GROWTH_EMBEDDING_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'bge-m3', input: text }),
    });
    if (!response.ok) throw new Error('embedder http');
    const payload = (await response.json()) as { embedding?: number[] };
    if (!payload.embedding?.length) throw new Error('embedder empty');
    return { vector: payload.embedding, embedder: 'bge-m3', fallback: false };
  } catch {
    return local();
  }
}

void localFallback;
