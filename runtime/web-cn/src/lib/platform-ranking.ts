import { platformNameZh } from './platform-variants';

const RANKING_NAMES: Record<string, string> = {
  xhs: '小红书', xiaohongshu: '小红书', redbook: '小红书', 小红书: '小红书',
  wechat: '微信公众号', wechat_mp: '微信公众号', wechat_oa: '微信公众号', wechat_official: '微信公众号',
  gongzhonghao: '微信公众号', mp: '微信公众号', 微信公众号: '微信公众号', 公众号: '微信公众号',
  douyin: '抖音', tiktok: '抖音', 抖音: '抖音',
  bilibili: 'B站', bili: 'B站', B站: 'B站', b站: 'B站',
  weibo: '微博', 微博: '微博',
  zhihu: '知乎', 知乎: '知乎',
  toutiao: '今日头条', jinritoutiao: '今日头条', 今日头条: '今日头条', 头条号: '今日头条',
  kuaishou: '快手', 快手: '快手',
  weixin: '视频号', wechat_channels: '视频号', shipinhao: '视频号', 视频号: '视频号',
  baijiahao: '百家号', 百家号: '百家号',
};

/** 单篇多平台排行：平台代号和已经是中文的名称都显示真实中文名，不再落到「其他平台」。 */
export function rankingPlatformName(value: string): string {
  const key = String(value ?? '').trim();
  if (!key) return '未标明平台';
  return RANKING_NAMES[key] || RANKING_NAMES[key.toLowerCase()] || (/[\u4e00-\u9fff]/.test(key) ? key : platformNameZh(key));
}

export function rankingPlatformNames(row: { platforms?: unknown; platformNames?: unknown }): string[] {
  const codes = Array.isArray(row.platforms) ? row.platforms.map((item) => String(item ?? '')).filter(Boolean) : [];
  const names = Array.isArray(row.platformNames) ? row.platformNames.map((item) => String(item ?? '')).filter(Boolean) : [];
  const source = codes.length ? codes : names;
  return source.map((item) => rankingPlatformName(item));
}
