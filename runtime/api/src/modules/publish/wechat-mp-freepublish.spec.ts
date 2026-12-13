import { submitWechatFreePublish, wechatMpReady, WECHAT_FREEPUBLISH_URL, WECHAT_MP_AUTH_HINT } from './wechat-mp-freepublish';

describe('公众号 freepublish', () => {
  const env = { WECHAT_MP_APP_ID: 'wx-test', WECHAT_MP_APP_SECRET: 'secret-test' } as NodeJS.ProcessEnv;

  it('没配置时明确提示需要企业主体认证，并且不请求微信', async () => {
    const fetchImpl = jest.fn();
    expect(wechatMpReady({}).hint).toBe(WECHAT_MP_AUTH_HINT);
    const result = await submitWechatFreePublish({ mediaId: 'm1' }, {}, fetchImpl);
    expect(result).toEqual({ ok: false, message: WECHAT_MP_AUTH_HINT });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('配好之后才请求 freepublish，返回值不带密钥', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce({ json: async () => ({ access_token: 'token-1' }) })
      .mockResolvedValueOnce({ json: async () => ({ errcode: 0, publish_id: 'pub-1' }) });
    const result = await submitWechatFreePublish({ mediaId: 'media-1' }, env, fetchImpl as never);
    expect(result).toEqual({ ok: true, publishId: 'pub-1' });
    expect(String(fetchImpl.mock.calls[1][0])).toBe(`${WECHAT_FREEPUBLISH_URL}?access_token=token-1`);
    expect(JSON.stringify(result)).not.toContain('secret-test');
  });

  it('没有草稿编号时不假装已经发出', async () => {
    const fetchImpl = jest.fn();
    const result = await submitWechatFreePublish({}, env, fetchImpl as never);
    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
