import { CN_PLANS } from './plans.constant';
import { effectiveEntitlements } from './effective-limits';
import { claimProTrial, proTrialActive, PRO_TRIAL_MS } from './cn-pro-trial';

describe('专业版 7 天体验', () => {
  const now = Date.parse('2026-12-13T00:00:00+08:00');

  it('没领过可以领一次，有效期 7 天', () => {
    const result = claimProTrial({}, 'user-1', now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Date.parse(result.record.expiresAt) - now).toBe(PRO_TRIAL_MS);
    expect(proTrialActive({ cnProTrial: result.record }, now + 1000).active).toBe(true);
  });

  it('同一人不能再领，过期后也不自动续', () => {
    const first = claimProTrial({}, 'user-1', now);
    if (!first.ok) throw new Error('claim');
    const again = claimProTrial({ cnProTrial: first.record }, 'user-1', now + PRO_TRIAL_MS + 1);
    expect(again.ok).toBe(false);
    expect(proTrialActive({ cnProTrial: first.record }, now + PRO_TRIAL_MS + 1).active).toBe(false);
  });

  it('体验期内 AI 图片、朗读、令牌按专业版一半，到期回到免费版', () => {
    const claimed = claimProTrial({}, 'user-1', now);
    if (!claimed.ok) throw new Error('claim');
    const pro = CN_PLANS.find((plan) => plan.id === 'pro')!;
    const during = effectiveEntitlements({ plan: 'free', limits: { cnProTrial: claimed.record } }, now + 1000);
    expect(during.limits.max_images_monthly).toBe(Math.floor((pro.monthlyImageQuota ?? 0) / 2));
    expect(during.limits.max_tts_chars_monthly).toBe(Math.floor((pro.monthlyTtsChars ?? 0) / 2));
    expect(during.limits.max_ai_tokens_monthly).toBe(Math.floor(pro.aiTokenQuota / 2));
    expect(during.limits.max_videos_monthly).toBe(Math.floor((pro.monthlyVideoQuota ?? 0) / 2));
    const after = effectiveEntitlements({ plan: 'free', limits: { cnProTrial: claimed.record } }, now + PRO_TRIAL_MS + 1);
    expect(after.limits.max_images_monthly).toBe(0);
    expect(after.plan).toBe('free');
  });
});
