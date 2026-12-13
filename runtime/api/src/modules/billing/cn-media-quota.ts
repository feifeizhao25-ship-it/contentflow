import { BadRequestException } from '@nestjs/common';
import { CN_PLANS } from './plans.constant';

export const VIDEO_NOT_LAUNCHED_MESSAGE = 'AI 视频即将上线，当前不能生成';
export const IMAGE_QUOTA_MESSAGE = '本月 AI 图片额度已用完，可升级套餐，或等下月恢复';
export const TTS_QUOTA_MESSAGE = '本月朗读字数额度已用完，可升级套餐，或等下月恢复';

export function videoLaunchBlocked(): { ok: false; message: string } {
  return { ok: false, message: VIDEO_NOT_LAUNCHED_MESSAGE };
}

export function assertMonthlyCount(used: number, add: number, limit: number, message: string): void {
  if (limit <= 0 || used + add > limit) throw new BadRequestException(message);
}

export function planMediaCaps(planId: string): { images: number; ttsChars: number; videos: number; videoLaunch: 'none' | 'coming_soon' } {
  const plan = CN_PLANS.find((item) => item.id === planId) ?? CN_PLANS[0];
  return {
    images: plan.monthlyImageQuota ?? 0,
    ttsChars: plan.monthlyTtsChars ?? 0,
    videos: plan.monthlyVideoQuota ?? 0,
    videoLaunch: plan.videoLaunch ?? 'none',
  };
}
