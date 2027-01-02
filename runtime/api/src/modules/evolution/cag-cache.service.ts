import { Inject, Injectable, Optional } from '@nestjs/common';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * 多端燕 CAG (Cache-Augmented Generation) 热点缓存：LRU + TTL，零额外大模型 Token 消耗。
 * 用于七大平台合规红线、高频爆款结构模板等热点查询。
 */
@Injectable()
export class CagHotCacheService {
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(@Optional() @Inject('CAG_MAX_SIZE') maxSize = 512, @Optional() @Inject('CAG_TTL_SECONDS') ttlSeconds = 1800) {
    this.maxSize = Math.max(1, maxSize);
    this.ttlMs = Math.max(1000, ttlSeconds * 1000);
  }

  static normalizeKey(query: string, namespace = 'duoduanyan_rag'): string {
    return `${namespace}:${(query || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
  }

  get<T>(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlSeconds?: number, now = Date.now()): void {
    const ttl = ttlSeconds ? Math.max(1000, ttlSeconds * 1000) : this.ttlMs;
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, expiresAt: now + ttl });
    while (this.store.size > this.maxSize) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) {
        this.store.delete(oldest);
        this.evictions += 1;
      }
    }
  }

  stats() {
    const total = this.hits + this.misses;
    return {
      size: this.store.size,
      max_size: this.maxSize,
      ttl_seconds: Math.round(this.ttlMs / 1000),
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hit_rate: total > 0 ? Number((this.hits / total).toFixed(4)) : 0,
    };
  }
}
