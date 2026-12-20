/// 国内版界面上的数字和平台名。一千以上不写成 1.2k。
String formatCount(int number) {
  if (number >= 10000) {
    final wan = number / 10000;
    final text = wan >= 10 ? wan.toStringAsFixed(0) : wan.toStringAsFixed(1);
    final trimmed = text.endsWith('.0') ? text.substring(0, text.length - 2) : text;
    return '$trimmed万';
  }
  return number.toString();
}

String platformName(String platform) {
  final raw = platform.trim();
  switch (raw) {
    case '抖音':
    case '小红书':
    case 'B站':
    case '微博':
    case '视频号':
    case '微信公众号':
    case '公众号':
    case '快手':
    case '知乎':
    case '今日头条':
    case '头条号':
    case '百家号':
      return raw == '公众号' || raw == '头条号' ? (raw == '公众号' ? '微信公众号' : '今日头条') : raw;
  }
  switch (raw.toLowerCase()) {
    case 'douyin':
    case 'tiktok':
      return '抖音';
    case 'xiaohongshu':
    case 'xhs':
    case 'redbook':
      return '小红书';
    case 'bilibili':
    case 'bili':
      return 'B站';
    case 'weibo':
      return '微博';
    case 'weixin':
    case 'channels':
    case 'wechat_channels':
    case 'shipinhao':
      return '视频号';
    case 'wechat':
    case 'wechat_mp':
    case 'wechat_oa':
    case 'wechat_official':
    case 'gongzhonghao':
    case 'mp':
      return '微信公众号';
    case 'kuaishou':
      return '快手';
    case 'zhihu':
      return '知乎';
    case 'toutiao':
    case 'jinritoutiao':
      return '今日头条';
    case 'baijiahao':
    case 'baijia':
      return '百家号';
    default:
      return '其他平台';
  }
}

String rankingPlatformNames(dynamic platforms, dynamic platformNames) {
  final codes = platforms is List ? platforms.map((item) => item.toString()).where((item) => item.isNotEmpty).toList() : <String>[];
  final names = platformNames is List ? platformNames.map((item) => item.toString()).where((item) => item.isNotEmpty).toList() : <String>[];
  final source = codes.isNotEmpty ? codes : names;
  return source.map(platformName).join('、');
}
