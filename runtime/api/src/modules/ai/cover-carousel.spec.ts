import { generateQuoteCarousel, planCoverCarousel, splitQuoteLines } from './cover-carousel';
import { COVER_AI_MARK } from './platform-images';

describe('金句轮播', () => {
  it('未配置密钥时仍给出本地排版计划，不占额度', () => {
    const plan = planCoverCarousel(3, false, false);
    expect(plan.available).toBe(true);
    if (plan.available) expect(plan.localFallback).toBe(true);
    expect(plan.chargedImages).toBe(0);
  });

  it('从正文拆出中文金句，不够时补齐', () => {
    const lines = splitQuoteLines('冬天把室温调舒服', '先进屋换鞋。再把窗户关严。最后看一眼温度计。', 3);
    expect(lines).toHaveLength(3);
    expect(lines.join('')).toMatch(/[\u3400-\u9fff]/);
    expect(lines.join('')).not.toMatch(/[A-Za-z]{2,}/);
  });

  it('本地回退生成真实可显示的金句图，并带 AI 生成标注', async () => {
    const result = await generateQuoteCarousel({
      count: 3,
      topic: '冬天把室温调舒服',
      script: '先进屋换鞋。再把窗户关严。最后看一眼温度计。',
      platform: 'wechat_mp',
      configured: false,
      quotaOk: false,
    });
    expect(result.available).toBe(true);
    expect(result.localFallback).toBe(true);
    expect(result.chargedImages).toBe(0);
    expect(result.images).toHaveLength(3);
    expect(result.notice).toContain('本地');
    for (const image of result.images) {
      expect(image.url.startsWith('data:image/svg+xml')).toBe(true);
      expect(image.aspectRatio).toBe('2.35:1');
      expect(image.aiGeneratedLabel).toBe(COVER_AI_MARK);
      expect(decodeURIComponent(image.url)).toContain('AI 生成');
      expect(image.url).not.toMatch(/placeholder|via\.placeholder|example\.com\/cover/i);
    }
  });
});
