import { platformRule, platformTitleLimit } from '../../ai/platform-adaptation';
import { scoreTitles } from '../../ai/title-scores';
import { titleLimitFor } from '../../ai/title-parser';
import { skillGuidanceForPrompt } from './skill-guidance';

describe('平台篇幅规则评测', () => {
  it('小红书正文上限按产品规则是 1000 字，并标明不是已核验', () => {
    const rule = platformRule('xhs');
    expect(rule.name).toBe('小红书');
    expect(rule.maxChars).toBe(1000);
    expect(rule.style).not.toMatch(/已核验|已审核/);
  });

  it('小红书标题上限是 20 字，其他平台仍是 50 字，超长标题不删除', () => {
    const previous = process.env.MARKET_REGION;
    delete process.env.MARKET_REGION;
    try {
      expect(titleLimitFor('xhs')).toBe(20);
      expect(titleLimitFor('xiaohongshu')).toBe(20);
      expect(titleLimitFor('douyin')).toBe(50);
      expect(titleLimitFor('wechat_mp')).toBe(50);
      expect(platformTitleLimit('xhs')).toBe(20);
      expect(platformTitleLimit('douyin')).toBe(50);
      expect(platformTitleLimit('zhihu')).toBe(50);
      const long = '一二三四五六七八九十'.repeat(3);
      const scored = scoreTitles([long, '短', '短二', '短三', '短四'], 'xhs');
      expect(scored.scores[0].title).toBe(long);
      expect(scored.scores[0].overLimit).toBe(true);
      expect(scored.scores[0].note).toContain('超出');
      expect(scoreTitles([long, '短', '短二', '短三', '短四'], 'douyin').scores[0].overLimit).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = previous;
    }
  });

  it('排期技能的方法会进入提示词，且没有写死钟点', () => {
    const text = skillGuidanceForPrompt('schedule');
    expect(text).toContain('20');
    expect(text).not.toContain('12:15');
    expect(text).not.toContain('20:30');
    expect(skillGuidanceForPrompt('nope')).toBe('');
  });
});
