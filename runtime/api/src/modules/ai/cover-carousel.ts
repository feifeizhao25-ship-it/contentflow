import { IMAGE_QUOTA_MESSAGE } from '../billing/cn-media-quota';

/** 轮播 3 到 9 张。未配置出图时不生成、不占额度；额度用完时与单张接口使用同一句提示。 */
export function planCoverCarousel(count: number, configured: boolean, quotaOk: boolean):
  | { available: false; notice: '待配置' | typeof IMAGE_QUOTA_MESSAGE; chargedImages: 0 }
  | { available: true; count: number; chargedImages: number; notice: '出图已配置，每张会计入图片额度' } {
  if (!configured) return { available: false, notice: '待配置', chargedImages: 0 };
  if (!quotaOk) return { available: false, notice: IMAGE_QUOTA_MESSAGE, chargedImages: 0 };
  return { available: true, count, chargedImages: count, notice: '出图已配置，每张会计入图片额度' };
}
