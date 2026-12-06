import { checkEntries, sourceFetchCacheKey } from './freshness';
import { LibEntry } from './util';

const entry = (): LibEntry => ({
  id: 'rule-1',
  title: 'Example',
  summary: '',
  category: 'test',
  source: { url: 'https://example.com/rule' },
  status: '现行',
  review_status: '待审核',
});

describe('来源抓取缓存键含市场', () => {
  it('同一地址在国内和国际不是同一条缓存', () => {
    const url = 'https://example.com/rule';
    expect(sourceFetchCacheKey('cn', url)).not.toBe(sourceFetchCacheKey('global', url));
    expect(sourceFetchCacheKey(' CN ', url).startsWith('cn\n')).toBe(true);
  });

  it('换市场会重新抓取，同一市场会复用', async () => {
    const cache = new Map();
    let calls = 0;
    const fetch = async (url: string) => {
      calls += 1;
      return { url, status: 200, title: 'Rule', text: 'The rule text stays the same.' };
    };
    const now = new Date('2026-12-06T00:00:00Z');
    await checkEntries([entry()], undefined, fetch, now, { product: 'cn', cache });
    await checkEntries([entry()], undefined, fetch, now, { product: 'global', cache });
    expect(calls).toBe(2);
    await checkEntries([entry()], undefined, fetch, now, { product: 'cn', cache });
    expect(calls).toBe(2);
  });
});
