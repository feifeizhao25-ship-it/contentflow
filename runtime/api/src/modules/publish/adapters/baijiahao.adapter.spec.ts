import { BaijiahaoAdapter } from './baijiahao.adapter';

const creds = {
  BAIJIAHAO_APP_ID: 'bjh-app',
  BAIJIAHAO_APP_TOKEN: 'bjh-token',
  BAIJIAHAO_ORIGIN_URL: 'https://example.cn/origin',
};

function jsonResponse(body: unknown) {
  return { ok: true, json: async () => body } as Response;
}

describe('BaijiahaoAdapter', () => {
  const payload: any = {
    contentId: 'c1',
    title: '春日咖啡冲煮笔记',
    body: '今天记录一组手冲参数，水温与粉水比都写清楚。',
    bodyHtml: '<p>今天记录一组手冲参数，水温与粉水比都写清楚。</p>',
    coverUrl: 'https://cdn.example.cn/cover.jpg',
  };

  it('未配置凭证时安全降级', async () => {
    const adapter = new BaijiahaoAdapter().useDeps({ env: {} });
    expect(adapter.isLive).toBe(false);
    const result = await adapter.createPost(payload);
    expect(result.errorCode).toBe('OFFICIAL_API_UNCONFIGURED');
    expect(result.humanMessage).toMatch(/浏览器助手/);
  });

  it('纯视频引导改用浏览器助手', async () => {
    const adapter = new BaijiahaoAdapter().useDeps({ env: creds });
    const result = await adapter.createPost({ ...payload, mediaUrls: ['https://cdn.example.cn/a.mp4'] });
    expect(result.errorCode).toBe('USE_BROWSER_HELPER');
    expect(result.humanMessage).toMatch(/多端燕浏览器助手/);
  });

  it('图文推送、状态查询与撤回可走通', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      const text = String(url);
      if (text.includes('/article/publish')) return jsonResponse({ errno: 0, data: { article_id: 'art-1' } });
      if (text.includes('/query/status')) return jsonResponse({ errno: 0, data: { 'art-1': { collection: 'publish' } } });
      if (text.includes('/article/withdraw')) return jsonResponse({ errno: 0, data: { article_id: 'art-1' } });
      return jsonResponse({ errno: 0 });
    });
    const adapter = new BaijiahaoAdapter().useDeps({ env: creds, fetchImpl: fetchImpl as any });
    const created = await adapter.createPost(payload);
    expect(created.data?.externalId).toBe('art-1');
    expect((await adapter.queryStatus('acc', 'art-1')).data?.status).toBe('published');
    expect((await adapter.withdraw('art-1')).ok).toBe(true);
  });

  it('官方接口失败时不宣称已发布', async () => {
    const adapter = new BaijiahaoAdapter().useDeps({
      env: creds,
      fetchImpl: jest.fn(async () => jsonResponse({ errno: 60001001 })) as any,
    });
    const failed = await adapter.createPost(payload);
    expect(failed.ok).toBe(false);
    expect(JSON.stringify(failed)).not.toMatch(/已发布/);
  });
});
