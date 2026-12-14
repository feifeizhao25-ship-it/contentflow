/** 轮播 3 到 9 张。未配置出图时不生成、不占图片额度。 */
export function planCoverCarousel(count: number, configured: boolean): { available: false; notice: '待配置'; chargedImages: 0 } | { available: true; count: number; chargedImages: number } {
  if (!configured) return { available: false, notice: '待配置', chargedImages: 0 };
  return { available: true, count, chargedImages: count };
}
