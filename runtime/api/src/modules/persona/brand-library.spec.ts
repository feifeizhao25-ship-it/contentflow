import { chunkBrandText, decodeBrandFile, searchBrandChunks, BRAND_DOC_MAX_BYTES } from './brand-library';
import { signHandoff, readHandoff } from '../publish/handoff-token';
import { engagementTakeaway } from '../analytics/engagement-takeaways';
import { retoneText } from '../ai/variant-edit';

describe('brand library tenant isolation', () => {
  const chunks = [
    { id: 'a1', tenantId: 'A', heading: '甲资料', content: '品牌只说清晨手冲' },
    { id: 'b1', tenantId: 'B', heading: '乙资料', content: '品牌只说深夜烘焙' },
  ];

  it('tenant A cannot retrieve tenant B chunks', () => {
    const hits = searchBrandChunks('烘焙', chunks, 'A');
    expect(hits.map((hit) => hit.chunkId)).not.toContain('b1');
    expect(searchBrandChunks('烘焙', chunks, 'B').map((hit) => hit.chunkId)).toEqual(['b1']);
  });

  it('chunks text and rejects oversized uploads', () => {
    expect(chunkBrandText('a.txt', '字'.repeat(450))).toHaveLength(2);
    const big = Buffer.alloc(BRAND_DOC_MAX_BYTES + 1, 0x61).toString('base64');
    const rejected = decodeBrandFile('a.txt', { base64: big });
    expect('error' in rejected && rejected.error).toMatch(/不能超过/);
  });
});

describe('handoff token', () => {
  it('expires after 15 minutes and rejects another secret', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    const token = signHandoff({ taskId: 'task-1', tenantId: 'tenant-a' }, 'secret-secret-secret-secret-secret', now);
    expect(readHandoff(token, 'secret-secret-secret-secret-secret', now + 14 * 60 * 1000)).toMatchObject({ taskId: 'task-1' });
    expect(readHandoff(token, 'secret-secret-secret-secret-secret', now + 16 * 60 * 1000)).toEqual({ error: 'expired' });
    expect(readHandoff(token, 'other-secret-other-secret-other', now)).toEqual({ error: 'invalid' });
  });
});

describe('engagement takeaway', () => {
  it('refuses a conclusion below 3 samples and names the highest save rate otherwise', () => {
    expect(engagementTakeaway([{ platform: '小红书', views: 10, likes: 1, comments: 0, saves: 2, shares: 0, followers: 0, source: 'user' }]).message).toBe('样本不足');
    const result = engagementTakeaway([
      { platform: '小红书', views: 100, likes: 1, comments: 0, saves: 5, shares: 0, followers: 0, source: 'user' },
      { platform: '微博', views: 100, likes: 1, comments: 0, saves: 40, shares: 0, followers: 0, source: 'user' },
      { platform: '知乎', views: 100, likes: 1, comments: 0, saves: 10, shares: 0, followers: 0, source: 'wechat_mp' },
    ]);
    expect(result.message).toBe('本周收藏率最高的平台是微博');
  });
});

describe('single platform tone', () => {
  it('only substitutes existing wording', () => {
    expect(retoneText('因此要另外说明。', 'colloquial')).toBe('所以要另外说明。');
    expect(retoneText('所以要另外说明。', 'professional')).toBe('因此要此外说明。');
  });
});
