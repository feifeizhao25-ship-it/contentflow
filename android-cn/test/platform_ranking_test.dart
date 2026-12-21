import 'package:flutter_test/flutter_test.dart';
import 'package:contentflow_cn/core/cn_format.dart';

void main() {
  test('单篇多平台排行显示真实中文平台名，不落到其他平台', () {
    expect(platformName('wechat_mp'), '微信公众号');
    expect(platformName('wechat'), '微信公众号');
    expect(platformName('xiaohongshu'), '小红书');
    expect(platformName('xhs'), '小红书');
    expect(platformName('douyin'), '抖音');
    expect(platformName('bilibili'), 'B站');
    expect(platformName('weibo'), '微博');
    expect(platformName('zhihu'), '知乎');
    expect(platformName('toutiao'), '今日头条');
    expect(platformName('kuaishou'), '快手');
    expect(platformName('微信公众号'), '微信公众号');
    expect(platformName('小红书'), '小红书');
    expect(platformName('baijiahao'), '百家号');
    expect(platformName('weixin'), '视频号');
    expect(platformName('wechat_mp'), '微信公众号');
    expect(
      rankingPlatformNames(['wechat_mp', 'xhs', 'douyin', 'bilibili', 'weibo', 'zhihu', 'toutiao', 'kuaishou'], const []),
      '微信公众号、小红书、抖音、B站、微博、知乎、今日头条、快手',
    );
    expect(
      rankingPlatformNames(const [], ['微信公众号', '小红书', '抖音']),
      '微信公众号、小红书、抖音',
    );
  });
}
