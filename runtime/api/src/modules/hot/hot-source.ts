/**
 * 热点数据源适配器。只从已签约的授权服务取数，不编造热榜。
 */
export const HOT_UNSIGNED_MESSAGE = '待签约接入授权热点源';
export const HOT_PROVIDER_DOWN_MESSAGE = '授权热点源暂时不可用，本次没有展示热点（不会用编造数据代替）';

export interface HotTopicRecord {
  id: string;
  topic: string;
  heat: number;
  platform: string;
  fetchedAt: string;
  source: string;
}

export interface HotListResult {
  available: boolean;
  source: string | null;
  fetchedAt: string | null;
  topics: HotTopicRecord[];
  message: string;
  adapter: string;
}

export interface HotSourceAdapter {
  readonly id: string;
  displayName(): string;
  isConfigured(): boolean;
  fetchTopics(platform: string, category?: string): Promise<HotListResult>;
}

export function unsignedHotResult(adapter = 'unsigned'): HotListResult {
  return {
    available: false,
    source: null,
    fetchedAt: null,
    topics: [],
    message: HOT_UNSIGNED_MESSAGE,
    adapter,
  };
}

export function stampHotTopic(
  raw: { id?: unknown; topic?: unknown; heat?: unknown; platform?: unknown; fetchedAt?: unknown; source?: unknown },
  index: number,
  fallback: { platform: string; fetchedAt: string; source: string },
): HotTopicRecord | null {
  if (!raw || typeof raw.topic !== 'string' || !raw.topic.trim()) return null;
  const fetchedAt = typeof raw.fetchedAt === 'string' && Number.isFinite(Date.parse(raw.fetchedAt))
    ? new Date(raw.fetchedAt).toISOString()
    : fallback.fetchedAt;
  const source = typeof raw.source === 'string' && raw.source.trim()
    ? String(raw.source).slice(0, 80)
    : fallback.source;
  return {
    id: String(raw.id ?? index),
    topic: String(raw.topic).slice(0, 100),
    heat: Number.isFinite(Number(raw.heat)) ? Number(raw.heat) : 0,
    platform: String(raw.platform ?? fallback.platform),
    fetchedAt,
    source,
  };
}

export class UnsignedHotAdapter implements HotSourceAdapter {
  readonly id = 'unsigned';
  displayName(): string {
    return HOT_UNSIGNED_MESSAGE;
  }
  isConfigured(): boolean {
    return false;
  }
  async fetchTopics(_platform?: string, _category?: string): Promise<HotListResult> {
    return unsignedHotResult(this.id);
  }
}

export class HttpHotAdapter implements HotSourceAdapter {
  readonly id = 'http-authorized';
  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly name: string,
    private readonly fetchFn: typeof fetch,
    private readonly warn: (message: string) => void,
  ) {}

  displayName(): string {
    return this.name;
  }

  isConfigured(): boolean {
    return Boolean(this.url);
  }

  async fetchTopics(platform: string, category?: string): Promise<HotListResult> {
    try {
      const u = new URL(`${this.url}/hot`);
      u.searchParams.set('platform', platform || 'xhs');
      if (category) u.searchParams.set('category', category);
      const res = await this.fetchFn(u.toString(), {
        headers: this.key ? { Authorization: `Bearer ${this.key}` } : {},
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`hot provider ${res.status}`);
      const data: any = await res.json();
      const fetchedAt = typeof data?.fetchedAt === 'string' && Number.isFinite(Date.parse(data.fetchedAt))
        ? new Date(data.fetchedAt).toISOString()
        : new Date().toISOString();
      const topics = (Array.isArray(data?.topics) ? data.topics : [])
        .map((item: unknown, index: number) => stampHotTopic(item as any, index, { platform, fetchedAt, source: this.name }))
        .filter((item: HotTopicRecord | null): item is HotTopicRecord => Boolean(item));
      return { available: true, source: this.name, fetchedAt, topics, message: '', adapter: this.id };
    } catch (error: any) {
      this.warn(`hot provider failed: ${error?.message ?? error}`);
      return {
        available: false,
        source: null,
        fetchedAt: null,
        topics: [],
        message: HOT_PROVIDER_DOWN_MESSAGE,
        adapter: this.id,
      };
    }
  }
}

export function resolveHotAdapter(env: Record<string, string | undefined>, fetchFn: typeof fetch, warn: (message: string) => void): HotSourceAdapter {
  const url = String(env.HOT_PROVIDER_URL || '').replace(/\/$/, '');
  if (!url) return new UnsignedHotAdapter();
  return new HttpHotAdapter(
    url,
    String(env.HOT_PROVIDER_KEY || ''),
    String(env.HOT_PROVIDER_NAME || '已签约热点数据服务'),
    fetchFn,
    warn,
  );
}
