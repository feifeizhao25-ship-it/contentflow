import { listWechatComments, mutateWechatComment } from './wechat-mp-comments';
import { pullWechatArticleStats } from './wechat-mp-stats';

describe('公众号数据与留言', () => {
  const env = { WECHAT_MP_APP_ID: 'app', WECHAT_MP_APP_SECRET: 'secret' } as NodeJS.ProcessEnv;

  it('没有密钥时不请求接口，并提示待配置', async () => {
    const fetchImpl = jest.fn();
    expect(await pullWechatArticleStats({ msgDataId: '1' }, {}, fetchImpl)).toEqual({ available: false, notice: '待配置' });
    expect(await listWechatComments({}, fetchImpl)).toEqual({ available: false, notice: '待配置' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('接口失败时改为不可用，不编造数字', async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new Error('down'));
    expect(await pullWechatArticleStats({ msgDataId: '1' }, env, fetchImpl as any)).toEqual({ available: false, notice: '接口不可用' });
  });

  it('编辑不能回复留言', async () => {
    const out = await mutateWechatComment('reply', 'editor', env, jest.fn() as any);
    expect(out).toEqual({ ok: false, notice: '只有所有者或管理员可以处理留言' });
  });
});
