/** 合规档案、回流看板等处把平台别名收成同一套内部代号，避免「小红书」和 xhs 对不上。 */

const CANONICAL: Record<string, string> = {
  xhs: 'xhs',
  xiaohongshu: 'xhs',
  redbook: 'xhs',
  小红书: 'xhs',
  wechat: 'wechat_mp',
  wechat_mp: 'wechat_mp',
  wechat_oa: 'wechat_mp',
  wechat_official: 'wechat_mp',
  gongzhonghao: 'wechat_mp',
  mp: 'wechat_mp',
  微信公众号: 'wechat_mp',
  公众号: 'wechat_mp',
  微信: 'wechat_mp',
  douyin: 'douyin',
  tiktok: 'douyin',
  抖音: 'douyin',
  bilibili: 'bilibili',
  bili: 'bilibili',
  b站: 'bilibili',
  B站: 'bilibili',
  哔哩哔哩: 'bilibili',
  weibo: 'weibo',
  微博: 'weibo',
  zhihu: 'zhihu',
  知乎: 'zhihu',
  toutiao: 'toutiao',
  jinritoutiao: 'toutiao',
  今日头条: 'toutiao',
  头条号: 'toutiao',
  头条: 'toutiao',
  kuaishou: 'kuaishou',
  快手: 'kuaishou',
  weixin: 'weixin',
  wechat_channels: 'weixin',
  shipinhao: 'weixin',
  channels: 'weixin',
  视频号: 'weixin',
  baijiahao: 'baijiahao',
  baijia: 'baijiahao',
  百家号: 'baijiahao',
};

export function canonicalPlatform(raw: string | null | undefined): string {
  const key = String(raw ?? '').trim();
  if (!key) return '';
  return CANONICAL[key] || CANONICAL[key.toLowerCase()] || key.toLowerCase();
}

export function platformsMatch(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = canonicalPlatform(left);
  const b = canonicalPlatform(right);
  return Boolean(a && b && a === b);
}

export function canonicalPlatformList(values: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const value of values) {
    const key = canonicalPlatform(value);
    if (key && !out.includes(key)) out.push(key);
  }
  return out;
}
