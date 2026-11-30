import { createHash } from 'crypto';

/**
 * 相同提示词的文本结果缓存。
 * 键 = SHA-256(市场, 是否桩, 模型, 最大令牌, 温度, 路由, 提示词原文)。
 * 本地桩的结果不写入，避免关掉桩之后仍把示例当成模型输出。
 */
export interface CachedTextResult {
  content: string;
  model: string;
  provider: string;
  cost_amount: number | null;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export function promptCacheKey(parts: {
  market: string;
  stub: boolean;
  prompt: string;
  model?: string;
  maxTokens: number;
  temperature: number;
  route?: string;
}): string {
  const canonical = JSON.stringify([
    parts.market,
    parts.stub,
    parts.model ?? '',
    parts.maxTokens,
    parts.temperature,
    parts.route ?? '',
    parts.prompt,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

export class PromptResultCache {
  private readonly store = new Map<string, { value: CachedTextResult; at: number }>();

  constructor(
    private readonly ttlMs = 10 * 60 * 1000,
    private readonly maxEntries = 200,
  ) {}

  read(key: string, now = Date.now()): CachedTextResult | null {
    const row = this.store.get(key);
    if (!row) return null;
    if (now - row.at > this.ttlMs) {
      this.store.delete(key);
      return null;
    }
    return row.value;
  }

  storeResult(key: string, value: CachedTextResult, now = Date.now()): void {
    if (value.provider === 'local') return;
    if (!value.content.trim()) return;
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    this.store.set(key, { value, at: now });
  }
}
