import { canonicalPlatform, canonicalPlatformList, platformsMatch } from './platform-canonical';

describe('平台别名收成同一内部代号', () => {
  it('小红书和微信公众号的中英文别名都能对上', () => {
    expect(canonicalPlatform('xiaohongshu')).toBe('xhs');
    expect(canonicalPlatform('小红书')).toBe('xhs');
    expect(canonicalPlatform('xhs')).toBe('xhs');
    expect(canonicalPlatform('wechat')).toBe('wechat_mp');
    expect(canonicalPlatform('wechat_official')).toBe('wechat_mp');
    expect(canonicalPlatform('微信公众号')).toBe('wechat_mp');
    expect(canonicalPlatform('wechat_mp')).toBe('wechat_mp');
    expect(platformsMatch('xiaohongshu', 'xhs')).toBe(true);
    expect(platformsMatch('微信公众号', 'wechat')).toBe(true);
    expect(platformsMatch('weixin', 'wechat_mp')).toBe(false);
  });

  it('其余国内平台别名也能对上，列表去重', () => {
    expect(canonicalPlatform('抖音')).toBe('douyin');
    expect(canonicalPlatform('B站')).toBe('bilibili');
    expect(canonicalPlatform('微博')).toBe('weibo');
    expect(canonicalPlatform('知乎')).toBe('zhihu');
    expect(canonicalPlatform('今日头条')).toBe('toutiao');
    expect(canonicalPlatform('快手')).toBe('kuaishou');
    expect(canonicalPlatformList(['xiaohongshu', 'xhs', '微信公众号', 'wechat'])).toEqual(['xhs', 'wechat_mp']);
  });
});
