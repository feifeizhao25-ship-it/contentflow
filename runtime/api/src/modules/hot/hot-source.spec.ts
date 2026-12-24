import { HttpHotAdapter, UnsignedHotAdapter, resolveHotAdapter, stampHotTopic } from './hot-source';

describe('热点数据源适配器', () => {
  it('未签约时返回规范空态，不编造热榜', async () => {
    const adapter = new UnsignedHotAdapter();
    expect(adapter.isConfigured()).toBe(false);
    const result = await adapter.fetchTopics('xhs');
    expect(result.available).toBe(false);
    expect(result.topics).toEqual([]);
    expect(result.message).toBe('待签约接入授权热点源');
  });

  it('每条热点都补上来源和抓取时间', () => {
    const stamped = stampHotTopic({ topic: '城市骑行', heat: 12 }, 0, {
      platform: 'xhs',
      fetchedAt: '2026-12-24T00:00:00.000Z',
      source: '已签约热点数据服务',
    });
    expect(stamped?.source).toBe('已签约热点数据服务');
    expect(stamped?.fetchedAt).toBe('2026-12-24T00:00:00.000Z');
  });

  it('没有地址时解析为未签约适配器', () => {
    const adapter = resolveHotAdapter({}, fetch, () => undefined);
    expect(adapter.id).toBe('unsigned');
  });

  it('授权服务失败时不编造数据', async () => {
    const adapter = new HttpHotAdapter('https://hot.example.cn', '', '签约机构', (async () => { throw new Error('down'); }) as any, () => undefined);
    const result = await adapter.fetchTopics('douyin');
    expect(result.available).toBe(false);
    expect(result.topics).toEqual([]);
    expect(result.message).toContain('不会用编造数据代替');
  });
});
