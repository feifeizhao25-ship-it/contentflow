import { BilibiliAdapter } from './bilibili.adapter';

const creds = {
  BILIBILI_CLIENT_ID: 'cli-test',
  BILIBILI_CLIENT_SECRET: 'secret-test',
  BILIBILI_REDIRECT_URI: 'https://app.example.cn/oauth/bilibili',
};

function jsonResponse(body: unknown, ok = true) {
  return {
    ok,
    json: async () => body,
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  } as Response;
}

describe('BilibiliAdapter', () => {
  const payload: any = {
    contentId: 'c1',
    title: '春日手冲咖啡记录',
    body: '今天分享手冲参数',
    mediaUrls: ['https://cdn.example.cn/a.mp4'],
    hashtags: ['咖啡'],
    extra: { tid: 21, accessToken: 'tok', accountId: 'acc-1', videoBytes: Buffer.from('video-bytes') },
  };

  it('未配置凭证时安全降级，不宣称已发布', async () => {
    const adapter = new BilibiliAdapter().useDeps({ env: {} });
    expect(adapter.isLive).toBe(false);
    const result = await adapter.createPost(payload);
    expect(result.ok).toBe(false);
    expect(result.errorCode).toBe('OFFICIAL_API_UNCONFIGURED');
    expect(result.humanMessage).toMatch(/浏览器助手/);
    expect(JSON.stringify(result)).not.toMatch(/发布成功|已发布/);
  });

  it('授权码可换取访问凭证，刷新令牌可续期', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { access_token: 'a1', refresh_token: 'r1', expires_in: 3600 } }))
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { access_token: 'a2', refresh_token: 'r2', expires_in: 3600 } }));
    const adapter = new BilibiliAdapter().useDeps({ env: creds, fetchImpl: fetchImpl as any });
    const exchanged = await adapter.exchangeAuthorizationCode('code-1');
    expect(exchanged.ok).toBe(true);
    expect(exchanged.data?.accessToken).toBe('a1');
    const refreshed = await adapter.refreshAccessToken('r1');
    expect(refreshed.data?.accessToken).toBe('a2');
    expect(adapter.authorizeUrl('st').data?.authUrl).toContain('account.bilibili.com');
  });

  it('小文件走预处理与整片上传后提交稿件', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (String(url).includes('/video/init')) return jsonResponse({ code: 0, data: { upload_token: 'up-1' } });
      if (String(url).includes('/video/v2/upload')) return jsonResponse({ code: 0 });
      if (String(url).includes('add-by-utoken')) return jsonResponse({ code: 0, data: { resource_id: 'BV1xx411c7mD' } });
      if (String(url).includes('/archive/view')) return jsonResponse({ code: 0, data: { state: 0, video_info: { share_url: 'https://www.bilibili.com/video/BV1xx411c7mD' } } });
      return jsonResponse({ code: 0 });
    });
    const counters = new Map<string, number>();
    const adapter = new BilibiliAdapter().useDeps({
      env: { ...creds, BILIBILI_PEAK_START_HOUR: '23', BILIBILI_PEAK_END_HOUR: '23' },
      fetchImpl: fetchImpl as any,
      now: () => new Date('2026-12-30T04:00:00+08:00'),
      counters,
    });
    const created = await adapter.createPost(payload);
    expect(created.ok).toBe(true);
    expect(created.data?.externalId).toBe('BV1xx411c7mD');
    const status = await adapter.queryStatus('acc-1', 'BV1xx411c7mD');
    expect(status.data?.status).toBe('published');
  });

  it('超过一百兆走分片上传与合片', async () => {
    const big = Buffer.alloc(100 * 1024 * 1024 + 10, 7);
    const fetchImpl = jest.fn(async (url: string) => {
      if (String(url).includes('/video/init')) return jsonResponse({ code: 0, data: { upload_token: 'up-2' } });
      if (String(url).includes('/part/upload')) return jsonResponse({ code: 0 });
      if (String(url).includes('/video/complete')) return jsonResponse({ code: 0 });
      return jsonResponse({ code: 0 });
    });
    const adapter = new BilibiliAdapter().useDeps({
      env: { ...creds, BILIBILI_PEAK_START_HOUR: '23', BILIBILI_PEAK_END_HOUR: '23' },
      fetchImpl: fetchImpl as any,
      now: () => new Date('2026-12-30T04:00:00+08:00'),
    });
    const uploaded = await adapter.uploadMedia({ ...payload, extra: { ...payload.extra, videoBytes: big } });
    expect(uploaded.ok).toBe(true);
    expect(fetchImpl.mock.calls.some((call) => String(call[0]).includes('part_number=1'))).toBe(true);
    expect(fetchImpl.mock.calls.some((call) => String(call[0]).includes('/video/complete'))).toBe(true);
  });

  it('单日上限与高峰错峰会拒绝投稿', async () => {
    const counters = new Map<string, number>([['bilibili:daily:acc-1:2026-12-30', 5]]);
    const adapter = new BilibiliAdapter().useDeps({
      env: { ...creds, BILIBILI_DAILY_PUBLISH_LIMIT: '5', BILIBILI_PEAK_START_HOUR: '19', BILIBILI_PEAK_END_HOUR: '22' },
      now: () => new Date('2026-12-30T12:00:00+08:00'),
      counters,
      fetchImpl: jest.fn() as any,
    });
    const limited = await adapter.createPost(payload);
    expect(limited.errorCode).toBe('DAILY_LIMIT');
    const peak = new BilibiliAdapter().useDeps({
      env: { ...creds, BILIBILI_PEAK_START_HOUR: '19', BILIBILI_PEAK_END_HOUR: '22' },
      now: () => new Date('2026-12-30T20:00:00+08:00'),
      counters: new Map(),
    });
    const blocked = await peak.createPost(payload);
    expect(blocked.errorCode).toBe('OFFPEAK_REQUIRED');
  });

  it('短剧漫剧给出备案提醒，上传失败明确失败', async () => {
    const adapter = new BilibiliAdapter().useDeps({
      env: { ...creds, BILIBILI_PEAK_START_HOUR: '23', BILIBILI_PEAK_END_HOUR: '23' },
      now: () => new Date('2026-12-30T04:00:00+08:00'),
      fetchImpl: jest.fn(async () => jsonResponse({ code: 1 })) as any,
    });
    const valid = await adapter.validate({ ...payload, title: '自制短剧第一集' });
    expect(valid.humanMessage).toMatch(/专项备案/);
    const failed = await adapter.uploadMedia(payload);
    expect(failed.ok).toBe(false);
  });
});
