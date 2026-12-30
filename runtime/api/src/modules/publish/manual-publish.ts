/**
 * 人工确认发布。
 *
 * 首发只有微信公众号可以走官方 freepublish，而且要已认证的企业主体。
 * 抖音、小红书、B站、视频号、微博、知乎、快手都不接自动发布：复制素材后打开官方发布页，用户自己点发布。
 * 微博不接接口。不要宣传一次代发到全部平台。
 */
import { canonicalPlatform } from '../../common/platform-canonical';

export const MANUAL_PLATFORMS: Record<string, { name: string; hosts: readonly string[]; publishUrl: string; guide: string }> = {
  douyin: {
    name: '抖音',
    hosts: ['douyin.com'],
    publishUrl: 'https://creator.douyin.com/',
    guide: '复制素材包后打开抖音创作服务平台，自己点发布，再回到这里记录状态。',
  },
  xhs: {
    name: '小红书',
    hosts: ['xiaohongshu.com', 'xhslink.com'],
    publishUrl: 'https://creator.xiaohongshu.com/',
    guide: '复制素材包后打开小红书创作服务平台，自己点发布，再回到这里记录状态。',
  },
  bilibili: {
    name: '哔哩哔哩',
    hosts: ['bilibili.com'],
    publishUrl: 'https://member.bilibili.com/platform/upload/text/edit',
    guide: '复制素材包后打开哔哩哔哩创作中心，自己点投稿，再回到这里记录状态。',
  },
  weixin: {
    name: '视频号',
    hosts: ['weixin.qq.com'],
    publishUrl: 'https://channels.weixin.qq.com/',
    guide: '复制素材包后打开视频号助手，自己点发布，再回到这里记录状态。请保留「AI 生成」标识。',
  },
  weibo: {
    name: '微博',
    hosts: ['weibo.com'],
    publishUrl: 'https://weibo.com/',
    guide: '复制素材包后打开微博，自己点发布，再回到这里记录状态。微博不接接口。',
  },
  zhihu: {
    name: '知乎',
    hosts: ['zhihu.com', 'zhuanlan.zhihu.com'],
    publishUrl: 'https://zhuanlan.zhihu.com/write',
    guide: '复制素材包后打开知乎创作中心，自己点发布，再回到这里记录状态。',
  },
  wechat_mp: {
    name: '公众号',
    hosts: ['mp.weixin.qq.com'],
    publishUrl: 'https://mp.weixin.qq.com/',
    guide: '这是人工确认发布，不是自动发布。复制文案后自己到公众号后台发表。手机端不承诺一键代发。',
  },
  toutiao: {
    name: '头条号',
    hosts: ['toutiao.com', 'mp.toutiao.com'],
    publishUrl: 'https://mp.toutiao.com/',
    guide: '复制素材包后打开头条号后台，自己点发布，再回到这里记录状态。',
  },
  baijiahao: {
    name: '百家号',
    hosts: ['baijiahao.baidu.com'],
    publishUrl: 'https://baijiahao.baidu.com/',
    guide: '复制素材包后打开百家号后台，自己点发布，再回到这里记录状态。',
  },
  kuaishou: {
    name: '快手',
    hosts: ['kuaishou.com', 'kuaishou.cn', 'gifshow.com', 'chenzhongtech.com'],
    publishUrl: 'https://cp.kuaishou.com/',
    guide: '复制素材包后打开快手创作者服务平台，自己点发布，再回到这里记录状态。',
  },
};

/** 公众号作品链接仍可回填，但不走人工确认代发。 */
const LINK_HOSTS: Record<string, { name: string; hosts: readonly string[] }> = {
  wechat_mp: { name: '公众号', hosts: ['mp.weixin.qq.com'] },
};

/**
 * 只有已配置的微信公众号可以走官方发布。其余平台一律 false。
 * 企业授权环境变量不再把抖音或 B站 变成自动发布。
 */
export function officialAutoPublishAllowed(platform: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (platform === 'wechat_mp') {
    return Boolean(String(env.WECHAT_MP_APP_ID ?? '').trim() && String(env.WECHAT_MP_APP_SECRET ?? '').trim());
  }
  if (platform === 'bilibili') {
    return Boolean(String(env.BILIBILI_CLIENT_ID ?? '').trim() && String(env.BILIBILI_CLIENT_SECRET ?? '').trim());
  }
  if (platform === 'kuaishou') {
    return Boolean(String(env.KUAISHOU_APP_ID ?? '').trim() && String(env.KUAISHOU_APP_SECRET ?? '').trim());
  }
  if (platform === 'baijiahao') {
    return Boolean(String(env.BAIJIAHAO_APP_ID ?? '').trim() && String(env.BAIJIAHAO_APP_TOKEN ?? '').trim());
  }
  return false;
}

export const MANUAL_PENDING = 'manual_pending';
export const MANUAL_DONE = 'manual_done';

export function isManualPlatform(platform: string): boolean {
  const key = canonicalPlatform(platform);
  return Object.prototype.hasOwnProperty.call(MANUAL_PLATFORMS, key);
}

/**
 * 回填的作品链接：只接受 https，且域名属于该平台（含子域名）。
 * 不访问这个链接，只保存。返回规范化后的链接，或抛出中文错误。
 */
export function normalizeManualPostUrl(platform: string, raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text) return null;
  if (text.length > 500) throw new Error('作品链接太长');
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error('作品链接格式不正确，请粘贴以 https:// 开头的完整链接');
  }
  if (url.protocol !== 'https:') throw new Error('作品链接必须以 https:// 开头');
  if (url.username || url.password) throw new Error('作品链接格式不正确');
  const host = url.hostname.toLowerCase();
  const entry = MANUAL_PLATFORMS[platform] ?? LINK_HOSTS[platform];
  const allowed = entry?.hosts ?? [];
  if (!allowed.some((h) => host === h || host.endsWith(`.${h}`))) {
    throw new Error(`请粘贴${entry?.name ?? '该平台'}的作品链接`);
  }
  url.hash = '';
  return url.toString();
}
