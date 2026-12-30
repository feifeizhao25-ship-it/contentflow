import { KuaishouAdapter } from './kuaishou.adapter';

const creds = {
  KUAISHOU_APP_ID: 'ks-app',
  KUAISHOU_APP_SECRET: 'ks-secret',
  KUAISHOU_REDIRECT_URI: 'https://app.example.cn/oauth/kuaishou',
};

function jsonResponse(body: unknown) {
  return { ok: true, json: async () => body } as Response;
}

describe('KuaishouAdapter', () => {
  const payload: any = {
    contentId: 'c1',
    title: '今日早餐做法',
    body: '三分钟就能做好',
    coverUrl: 'https://cdn.example.cn/cover.jpg',
    mediaUrls: ['https://cdn.example.cn/a.mp4'],
    extra: { accessToken: 'tok', accountId: 'acc-1', videoBytes: Buffer.from('video'), coverBytes: Buffer.from('cover') },
  };

  it('未配置凭证时安全降级', async () => {
    const adapter = new KuaishouAdapter().useDeps({ env: {} });
    expect(adapter.isLive).toBe(false);
    const result = await adapter.createPost(payload);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('OFFICIAL_API_UNCONFIGURED');
    expect(result.humanMessage).toMatch(/浏览器助手/);
  });

  it('授权码换票、刷新与授权地址可用', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(jsonResponse({ result: 1, access_token: 'a1', refresh_token: 'r1', expires_in: 3600, open_id: 'oid' }))
      .mockResolvedValueOnce(jsonResponse({ result: 1, access_token: 'a2', refresh_token: 'r2', expires_in: 3600 }));
    const adapter = new KuaishouAdapter().useDeps({ env: creds, fetchImpl: fetchImpl as any });
    expect((await adapter.exchangeAuthorizationCode('c')).data?.accessToken).toBe('a1');
    expect((await adapter.refreshAccessToken('r1')).data?.accessToken).toBe('a2');
    expect(adapter.authorizeUrl('st').data?.authUrl).toContain('open.kuaishou.com/oauth2/authorize');
  });

  it('导流文案会被前置拦截', async () => {
    const adapter = new KuaishouAdapter().useDeps({ env: creds });
    const blocked = await adapter.validate({ ...payload, body: '加微信领取资料' });
    expect(blocked.ok).toBe(false);
    expect(blocked.humanMessage).toMatch(/导流/);
  });

  it('初始化、上传、发布与状态查询可走通', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      const text = String(url);
      if (text.includes('start_upload')) return jsonResponse({ result: 1, upload_token: 'up', endpoint: 'uploader.example' });
      if (text.includes('/api/upload?')) return jsonResponse({ result: 1 });
      if (text.includes('/photo/publish')) return jsonResponse({ result: 1, video_info: { photo_id: 'photo-9' } });
      if (text.includes('/photo/info')) return jsonResponse({ result: 1, video_info: { pending: false } });
      return jsonResponse({ result: 1 });
    });
    const adapter = new KuaishouAdapter().useDeps({ env: creds, fetchImpl: fetchImpl as any });
    const created = await adapter.createPost(payload);
    expect(created.ok).toBe(true);
    expect(created.data?.externalId).toBe('photo-9');
    const status = await adapter.queryStatus('acc-1', 'photo-9');
    expect(status.data?.status).toBe('published');
  });

  it('大文件走分片上传，失败时明确失败', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      const text = String(url);
      if (text.includes('start_upload')) return jsonResponse({ result: 1, upload_token: 'up', endpoint: 'uploader.example' });
      if (text.includes('/fragment')) return jsonResponse({ result: 1 });
      if (text.includes('/complete')) return jsonResponse({ result: 0 });
      return jsonResponse({ result: 1 });
    });
    const adapter = new KuaishouAdapter().useDeps({ env: creds, fetchImpl: fetchImpl as any });
    const uploaded = await adapter.uploadMedia({
      ...payload,
      extra: { ...payload.extra, videoBytes: Buffer.alloc(10 * 1024 * 1024 + 8, 1) },
    });
    expect(uploaded.ok).toBe(false);
    expect(uploaded.humanMessage).toMatch(/分片合并/);
  });
});
