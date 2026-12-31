/** 国内版收件箱支持的平台。接口用 slug，界面只展示中文名。 */
export const INBOX_PLATFORMS = [
  'wechat_mp',
  'xhs',
  'douyin',
  'bilibili',
  'shipinhao',
  'kuaishou',
  'zhihu',
  'baijiahao',
] as const;

export type InboxPlatform = (typeof INBOX_PLATFORMS)[number];

export const INBOX_PLATFORM_ALIASES: Record<string, InboxPlatform> = {
  wechat_mp: 'wechat_mp',
  wechat: 'wechat_mp',
  gongzhonghao: 'wechat_mp',
  mp: 'wechat_mp',
  公众号: 'wechat_mp',
  微信公众号: 'wechat_mp',
  xhs: 'xhs',
  xiaohongshu: 'xhs',
  redbook: 'xhs',
  小红书: 'xhs',
  douyin: 'douyin',
  抖音: 'douyin',
  bilibili: 'bilibili',
  bili: 'bilibili',
  B站: 'bilibili',
  b站: 'bilibili',
  shipinhao: 'shipinhao',
  weixin: 'shipinhao',
  wechat_channels: 'shipinhao',
  视频号: 'shipinhao',
  kuaishou: 'kuaishou',
  快手: 'kuaishou',
  zhihu: 'zhihu',
  知乎: 'zhihu',
  baijiahao: 'baijiahao',
  baijia: 'baijiahao',
  百家号: 'baijiahao',
};

export const INBOX_KINDS = ['comment', 'dm'] as const;
export type InboxKind = (typeof INBOX_KINDS)[number];

export const INBOX_KIND_ALIASES: Record<string, InboxKind> = {
  comment: 'comment',
  评论: 'comment',
  dm: 'dm',
  message: 'dm',
  私信: 'dm',
};

export const INBOX_STATUSES = ['unread', 'pending_reply', 'replied', 'archived'] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

export const INBOX_STATUS_LABEL: Record<InboxStatus, string> = {
  unread: '未读',
  pending_reply: '待回复',
  replied: '已回复',
  archived: '已归档',
};

export const INBOX_INTENTS = ['high_intent', 'normal', 'negative', 'spam'] as const;
export type InboxIntent = (typeof INBOX_INTENTS)[number];

export const INBOX_INTENT_LABEL: Record<InboxIntent, string> = {
  high_intent: '高意向咨询',
  normal: '普通互动',
  negative: '负面预警',
  spam: '垃圾广告',
};

export const INBOX_KIND_LABEL: Record<InboxKind, string> = {
  comment: '评论',
  dm: '私信',
};

export const INBOX_CSV_HEADER = '平台,类型,作者,正文,发生时间,作品链接,外部编号';

export const INBOX_AUTO_SEND_REFUSAL = '多端燕不会自动对外发送评论或私信。请先复制草稿，到对应平台人工确认后再发出，然后回到这里标记已回复。';

export function normalizeInboxPlatform(raw: unknown): InboxPlatform | null {
  const key = String(raw ?? '').trim();
  if (!key) return null;
  return INBOX_PLATFORM_ALIASES[key] || INBOX_PLATFORM_ALIASES[key.toLowerCase()] || null;
}

export function normalizeInboxKind(raw: unknown): InboxKind | null {
  const key = String(raw ?? '').trim();
  if (!key) return null;
  return INBOX_KIND_ALIASES[key] || INBOX_KIND_ALIASES[key.toLowerCase()] || null;
}

export function isInboxStatus(value: unknown): value is InboxStatus {
  return INBOX_STATUSES.includes(String(value) as InboxStatus);
}

export function isInboxIntent(value: unknown): value is InboxIntent {
  return INBOX_INTENTS.includes(String(value) as InboxIntent);
}
