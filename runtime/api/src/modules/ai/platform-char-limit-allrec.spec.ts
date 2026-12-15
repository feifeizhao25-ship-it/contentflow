// 诊断报告 P1-15：平台变体按整条成品（含广告标识、AI 标识、确认行、标签）计数，不能超过平台上限。
import { adaptBodyForPlatform, adaptForPlatforms } from './platform-adaptation';

const LONG_EN = 'AI generated content\n' + Array.from({ length: 30 }, (_, i) => `Point ${i + 1}: keep sentences short and useful for readers.`).join('\n');
const LONG_CN = 'AI 生成内容\n' + Array.from({ length: 60 }, (_, i) => `第${i + 1}点：句子要短，信息要实。`).join('\n');

describe('platform variants respect the full character limit', () => {
  const prev = process.env.MARKET_REGION;
  afterEach(() => { process.env.MARKET_REGION = prev; });

  it('X variant (global) stays within 280 characters and keeps the labels and hashtags', () => {
    process.env.MARKET_REGION = 'global';
    const v = adaptBodyForPlatform(LONG_EN, 'x', 'winter tips', '#ad');
    expect(v.body.length).toBeLessThanOrEqual(280);
    expect(v.char_count).toBe(v.body.length);
    expect(v.body.startsWith('#ad\nAI generated content')).toBe(true);
    expect(v.body).toContain('#AIGenerated');
    expect(v.notes.join(' ')).toContain('labels and hashtags included');
    expect(/[\u4e00-\u9fff]/.test(v.body + v.notes.join(''))).toBe(false);
  });

  it('every global platform variant is within its own limit', () => {
    process.env.MARKET_REGION = 'global';
    const limits: Record<string, number> = { instagram: 2200, tiktok: 300, x: 280, linkedin: 3000, youtube: 5000, facebook: 2000 };
    const huge = LONG_EN + '\n' + 'x'.repeat(6000);
    for (const v of adaptForPlatforms(huge, Object.keys(limits), 'topic', '#ad')) {
      expect(v.body.length).toBeLessThanOrEqual(limits[v.platform]);
    }
  });

  it('domestic short platforms (抖音 300) count labels too', () => {
    process.env.MARKET_REGION = 'cn';
    const v = adaptBodyForPlatform(LONG_CN, 'douyin', '冬季', '广告');
    expect(v.body.length).toBeLessThanOrEqual(300);
    expect(v.body.startsWith('广告\nAI 生成内容')).toBe(true);
    expect(v.body).toContain('#AI生成内容');
  });

  it('short content is unchanged and keeps the confirm line', () => {
    process.env.MARKET_REGION = 'global';
    const v = adaptBodyForPlatform('AI generated content\nOne short tip.', 'x', 'tips');
    expect(v.body).toContain('One short tip.');
    expect(v.body).toContain('Confirm this version yourself before publishing.');
  });
});
