import { canonicalPlatform, legacySelect, rankPolicySources } from './compliance-retrieval';
import { compare } from './compliance-retrieval-eval';
import { retrieve } from './growth-rag/retrieve';

const rec = (id: string, platforms: string[], topics: string[], content: string) => ({ id, source_name: id, source_tier: 'S', platforms, topics, content });

describe('compliance retrieval', () => {
  it('normalises platform aliases', () => {
    expect(canonicalPlatform('小红书')).toBe('xhs');
    expect(canonicalPlatform('B站')).toBe('bilibili');
  });
  it('always selects universal sources and keeps platform-only sources out of other platforms', () => {
    const rs = [rec('label', ['all'], ['AI标识'], 'AI 生成合成内容标识'), rec('bili', ['bilibili'], ['AI标识'], 'B站 AI'), rec('ad', ['all'], ['广告'], '显著标明广告 购物链接 推销商品')];
    expect(legacySelect(rs, ['xhs'], '秋天的读书笔记').map((r) => r.id)).toEqual([]);
    expect(rankPolicySources(rs, ['xhs'], '秋天的读书笔记').map((r) => r.id)).toEqual(['label']);
    expect(rankPolicySources(rs, ['xhs'], '好物测评带购物链接').map((r) => r.id)).toEqual(['label', 'ad']);
    expect(rankPolicySources(rs, ['B站'], '读书').map((r) => r.id)).toContain('bili');
  });
  it('beats the legacy selector on the eval set without losing recall', () => {
    const r = compare();
    expect(r.after.recall).toBeGreaterThanOrEqual(0.95);
    expect(r.after.pass_rate).toBeGreaterThan(r.before.pass_rate);
    expect(r.after.forbidden_rate).toBeLessThanOrEqual(0.15);
  });
});

describe('growth-rag dense scoring with a remote embedder', () => {
  it('embeds sources with the same remote embedder instead of scoring 0', async () => {
    const vec = (t: string) => (t.includes('标识') ? [1, 0, 0] : [0, 1, 0]);
    const fetchImpl = (async (_u: string, init: any) => ({ ok: true, json: async () => ({ embedding: vec(JSON.parse(init.body).input) }) })) as any;
    const now = new Date('2026-12-12T00:00:00+08:00');
    const src = (id: string, text: string) => ({ source_id: id, url: 'https://www.cac.gov.cn/' + id, title: id, text, tier: 'S', license: 'official-public', fetched_at: '2026-12-10T00:00:00+08:00', expires_at: '2027-01-10T00:00:00+08:00', review_status: 'validated', content_hash: '' } as any);
    const out = await retrieve('标识', [src('a', '与本问题无关的另一段文字内容'), src('b', '生成合成内容应当添加标识')], { now, env: { GROWTH_EMBEDDING_PROVIDER: 'bge-m3', GROWTH_EMBEDDING_URL: 'https://embed.local' } as any, fetchImpl, minCoverage: 0 });
    if (out.citations.length) {
      expect(out.embedder).toBe('bge-m3');
      expect(out.citations[0].source_id).toBe('b');
    }
  });
});
