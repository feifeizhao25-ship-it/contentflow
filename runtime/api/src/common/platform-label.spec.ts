import { platformLabelZh } from './platform-label';

describe('国内平台中文名', () => {
  it('百家号、视频号和微信公众号不会互相顶替', () => {
    expect(platformLabelZh('baijiahao')).toBe('百家号');
    expect(platformLabelZh('weixin')).toBe('视频号');
    expect(platformLabelZh('wechat_mp')).toBe('微信公众号');
    expect(platformLabelZh('wechat')).toBe('微信公众号');
    expect(platformLabelZh('wechat_official')).toBe('微信公众号');
    expect(platformLabelZh('baijiahao')).not.toBe('其他平台');
    expect(platformLabelZh('weixin')).not.toBe('微信公众号');
  });
});
