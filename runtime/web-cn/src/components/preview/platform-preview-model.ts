/**
 * 平台示意预览的折叠长度。
 * 这是本产品的示意，不是平台官方规则，也不能当成平台实际渲染。
 */
export const PREVIEW_DISCLAIMER = '示意预览，非平台实际渲染';
export const PREVIEW_FOLD_NOTE = '示意折叠，非平台官方规则';

export const PREVIEW_PLATFORMS = [
  { id: 'xhs', name: '小红书', kind: 'note', foldAt: 80 },
  { id: 'wechat_mp', name: '公众号', kind: 'article', foldAt: 160 },
  { id: 'weibo', name: '微博', kind: 'card', foldAt: 140 },
  { id: 'douyin', name: '抖音', kind: 'vertical', foldAt: 60 },
  { id: 'weixin', name: '视频号', kind: 'vertical', foldAt: 60 },
  { id: 'bilibili', name: 'B站', kind: 'intro', foldAt: 100 },
  { id: 'zhihu', name: '知乎', kind: 'answer', foldAt: 140 },
  { id: 'toutiao', name: '头条号', kind: 'article', foldAt: 120 },
  { id: 'baijiahao', name: '百家号', kind: 'article', foldAt: 120 },
] as const;

export type PreviewPlatformId = (typeof PREVIEW_PLATFORMS)[number]['id'];
export type PreviewKind = (typeof PREVIEW_PLATFORMS)[number]['kind'];

export interface PreviewPlatform {
  id: string;
  name: string;
  kind: PreviewKind | 'generic';
  foldAt: number;
}

export function previewPlatform(id: string): PreviewPlatform {
  return PREVIEW_PLATFORMS.find((item) => item.id === id) ?? { id, name: '预览', kind: 'generic', foldAt: 120 };
}

export function stripPreviewMarkup(text: string): string {
  return String(text ?? '').replace(/<[^>]+>/g, '').replace(/^#{1,6}\s+/gm, '');
}

export function foldPreview(text: string, limit: number): { folded: boolean; preview: string; full: string } {
  const full = stripPreviewMarkup(text);
  if (full.length <= limit) return { folded: false, preview: full, full };
  return { folded: true, preview: full.slice(0, limit), full };
}

/** 只摘正文里已经写了的话题，不补示例标签。 */
export function previewHashtags(text: string): string[] {
  const found = stripPreviewMarkup(text).match(/#[^\s#]{1,30}/g) ?? [];
  return [...new Set(found)].slice(0, 8);
}
