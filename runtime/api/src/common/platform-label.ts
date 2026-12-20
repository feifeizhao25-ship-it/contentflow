/** 国内界面用的平台中文名。接口里的英文 slug 不得直接展示。 */
export const PLATFORM_LABEL_ZH: Record<string, string> = {
  wechat: '微信公众号',
  wechat_mp: '微信公众号',
  wechat_official: '微信公众号',
  weixin: '视频号',
  gongzhonghao: '微信公众号',
  mp: '微信公众号',
  wechat_oa: '微信公众号',
  微信公众号: '微信公众号',
  公众号: '微信公众号',
  xiaohongshu: '小红书',
  xhs: '小红书',
  小红书: '小红书',
  douyin: '抖音',
  抖音: '抖音',
  bilibili: 'B站',
  bili: 'B站',
  B站: 'B站',
  weibo: '微博',
  微博: '微博',
  zhihu: '知乎',
  知乎: '知乎',
  toutiao: '今日头条',
  jinritoutiao: '今日头条',
  今日头条: '今日头条',
  头条号: '今日头条',
  kuaishou: '快手',
  快手: '快手',
  shipinhao: '视频号',
  wechat_channels: '视频号',
  视频号: '视频号',
  baijiahao: '百家号',
  baijia: '百家号',
  百家号: '百家号',
};

export function platformLabelZh(id: string | null | undefined): string {
  const key = String(id ?? '').trim();
  if (!key) return '未标明平台';
  return PLATFORM_LABEL_ZH[key] || PLATFORM_LABEL_ZH[key.toLowerCase()] || key;
}

export function isRawPlatformSlug(value: string): boolean {
  return /^[a-z][a-z0-9_]*$/.test(value) && Boolean(PLATFORM_LABEL_ZH[value] || PLATFORM_LABEL_ZH[value.toLowerCase()]);
}
