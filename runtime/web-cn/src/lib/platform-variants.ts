/** 内容包多平台适配版本的解析与平台中文名（纯函数，供页面与测试共用）。 */
export interface PlatformVariantView {
  platform: string;
  title: string;
  body: string;
  hashtags: string[];
  char_count: number;
  notes: string[];
  rule_version: string;
  coverImage: string;
  aspectRatio: string;
  aiGeneratedLabel: string;
}

export const PLATFORM_NAMES_ZH: Record<string, string> = {
  xhs: '小红书', xiaohongshu: '小红书', redbook: '小红书', 小红书: '小红书',
  douyin: '抖音', 抖音: '抖音',
  wechat_channels: '视频号', shipinhao: '视频号', 视频号: '视频号', weixin: '视频号',
  wechat: '微信公众号', wechat_mp: '微信公众号', wechat_oa: '微信公众号', wechat_official: '微信公众号',
  mp: '微信公众号', gongzhonghao: '微信公众号', 微信公众号: '微信公众号', 公众号: '微信公众号',
  bilibili: 'B站', bili: 'B站', B站: 'B站',
  weibo: '微博', 微博: '微博',
  kuaishou: '快手', 快手: '快手',
  zhihu: '知乎', 知乎: '知乎',
  toutiao: '今日头条', jinritoutiao: '今日头条', 今日头条: '今日头条', 头条号: '今日头条',
  baijiahao: '百家号', baijia: '百家号', 百家号: '百家号',
};

export function platformNameZh(id: string): string {
  const key = String(id ?? '').trim();
  if (!key) return '其他平台';
  return PLATFORM_NAMES_ZH[key] ?? PLATFORM_NAMES_ZH[key.toLowerCase()] ?? '其他平台';
}

/** 从接口回复里取出适配版本；字段缺失的条目丢掉，不拿空字符串充数。 */
export function parsePlatformVariants(response: unknown): { titles: string[]; variants: PlatformVariantView[] } {
  const root: any = response && typeof response === 'object' ? response : {};
  const data: any = root?.data?.platform_variants ? root.data : root?.platform_variants ? root : root?.data ?? {};
  const titles = Array.isArray(data?.titles) ? data.titles.filter((t: unknown) => typeof t === 'string' && t.trim()) : [];
  const variants = (Array.isArray(data?.platform_variants) ? data.platform_variants : [])
    .filter((v: any) => v && typeof v.platform === 'string' && typeof v.body === 'string' && v.body.trim())
    .map((v: any) => ({
      platform: v.platform,
      title: typeof v.title === 'string' ? v.title : '',
      body: v.body,
      hashtags: Array.isArray(v.hashtags) ? v.hashtags.filter((h: unknown) => typeof h === 'string') : [],
      char_count: Number.isFinite(v.char_count) ? v.char_count : v.body.length,
      notes: Array.isArray(v.notes) ? v.notes.filter((n: unknown) => typeof n === 'string') : [],
      rule_version: typeof v.rule_version === 'string' ? v.rule_version : '',
      coverImage: typeof v.cover_image === 'string' ? v.cover_image : '',
      aspectRatio: typeof v.aspect_ratio === 'string' ? v.aspect_ratio : '',
      aiGeneratedLabel: typeof v.ai_generated_label === 'string' ? v.ai_generated_label : '',
    }));
  return { titles, variants };
}

