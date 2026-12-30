export const CORE_PLATFORM_IDS = ['xhs', 'douyin', 'weixin', 'toutiao', 'zhihu', 'bilibili'] as const;

export type CorePlatformId = (typeof CORE_PLATFORM_IDS)[number];

export interface PlatformInfo {
  id: CorePlatformId;
  name: string;
  publishUrl: string;
  analyticsUrl: string;
  host: string;
}

export const CORE_PLATFORMS: PlatformInfo[] = [
  {
    id: 'xhs',
    name: '小红书',
    host: 'creator.xiaohongshu.com',
    publishUrl: 'https://creator.xiaohongshu.com/publish/publish',
    analyticsUrl: 'https://creator.xiaohongshu.com/statistics',
  },
  {
    id: 'douyin',
    name: '抖音',
    host: 'creator.douyin.com',
    publishUrl: 'https://creator.douyin.com/creator-micro/content/upload',
    analyticsUrl: 'https://creator.douyin.com/creator-micro/data/stats',
  },
  {
    id: 'weixin',
    name: '视频号',
    host: 'channels.weixin.qq.com',
    publishUrl: 'https://channels.weixin.qq.com/platform/post/create',
    analyticsUrl: 'https://channels.weixin.qq.com/platform/statistic',
  },
  {
    id: 'toutiao',
    name: '今日头条',
    host: 'mp.toutiao.com',
    publishUrl: 'https://mp.toutiao.com/profile_v4/graphic/publish',
    analyticsUrl: 'https://mp.toutiao.com/profile_v4/analysis',
  },
  {
    id: 'zhihu',
    name: '知乎',
    host: 'zhuanlan.zhihu.com',
    publishUrl: 'https://zhuanlan.zhihu.com/write',
    analyticsUrl: 'https://www.zhihu.com/creator/analytics',
  },
  {
    id: 'bilibili',
    name: 'B站',
    host: 'member.bilibili.com',
    publishUrl: 'https://member.bilibili.com/platform/upload/video/frame',
    analyticsUrl: 'https://member.bilibili.com/platform/data/up',
  },
];

export function platformById(id: string): PlatformInfo | null {
  return CORE_PLATFORMS.find((item) => item.id === id) || null;
}

export function platformName(id: string): string {
  return platformById(id)?.name || '其他平台';
}

export function isCorePlatform(id: string): id is CorePlatformId {
  return (CORE_PLATFORM_IDS as readonly string[]).includes(id);
}
