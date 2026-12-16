/** 与 API titleLimitFor 一致：只有小红书标题是 20 字，其他平台仍是 50 字。 */
export const XHS_TITLE_LIMIT = 20;
export const OTHER_TITLE_LIMIT = 50;

export function titleCharCount(value: string): number {
  return [...value].length;
}

export function titleLimitFor(platform: string): number {
  const id = String(platform || '').toLowerCase();
  if (id === 'xhs' || id === 'xiaohongshu') return XHS_TITLE_LIMIT;
  return OTHER_TITLE_LIMIT;
}

/** 已有标题超限时只返回提示，调用方不得据此截断标题。 */
export function titleLimitNote(title: string, platform: string): string {
  const limit = titleLimitFor(platform);
  const count = titleCharCount(title);
  if (platform !== 'xhs' && platform !== 'xiaohongshu') return '';
  if (count <= limit) return '';
  return `小红书标题 ${count} / ${limit}，超出上限`;
}
