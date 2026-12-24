import { BadRequestException } from '@nestjs/common';
import { CN_PLANS } from './plans.constant';

export const VIDEO_NOT_LAUNCHED_MESSAGE = '5 秒 AI 视频按创作点扣费，当前没有配置视频模型，不能生成。图文加配音可以单独使用。';
export const IMAGE_QUOTA_MESSAGE = '本月 AI 图片额度已用完，可升级套餐，或等下月恢复';
export const IMAGE_NOT_INCLUDED_MESSAGE = '免费版暂不含 AI 配图额度，升级 VIP 即可解锁高清配图与金句轮播';

export function imageQuotaNotice(limit: number): string {
  return limit <= 0 ? IMAGE_NOT_INCLUDED_MESSAGE : IMAGE_QUOTA_MESSAGE;
}
export const TTS_QUOTA_MESSAGE = '本月朗读字数额度已用完，可升级套餐，或等下月恢复';
export const TTS_NOT_INCLUDED_MESSAGE = '当前版本暂不支持语音朗读，升级 VIP 即可使用';

export function videoLaunchBlocked(): { ok: false; message: string } {
  return { ok: false, message: VIDEO_NOT_LAUNCHED_MESSAGE };
}

export function assertMonthlyCount(used: number, add: number, limit: number, message: string): void {
  if (limit <= 0 || used + add > limit) throw new BadRequestException(message);
}

export function planMediaCaps(planId: string): { images: number; ttsChars: number; videos: number; creationPoints: number; videoLaunch: 'none' | 'coming_soon' } {
  const plan = CN_PLANS.find((item) => item.id === planId) ?? CN_PLANS[0];
  return {
    images: plan.monthlyImageQuota ?? 0,
    ttsChars: plan.monthlyTtsChars ?? 0,
    videos: plan.monthlyVideoQuota ?? 0,
    creationPoints: plan.monthlyCreationPoints ?? 0,
    videoLaunch: plan.videoLaunch ?? 'none',
  };
}
