import { PLATFORM_ADAPT_RULE_VERSION, adaptBodyForPlatform, adaptForPlatforms, shortenToLimit } from './platform-adaptation';
import { adaptOnePlatform } from './variant-edit';
describe('platform-adaptation（批2 正文逐平台改写）', () => {
  const body = 'AI 生成：本文由人工智能生成\n第一段讲结论。\n第二段讲细节，内容比较长需要展开说明。';
  it('抖音压缩为口播长度且保留AI标识', () => {
    const v = adaptBodyForPlatform(body, 'douyin', '效率');
    expect(v.body).toContain('AI 生成'); expect(v.char_count).toBeLessThanOrEqual(320 + 20); expect(v.hashtags).toContain('#效率');
  });
  it('公众号保留长文分段、无话题标签堆叠', () => {
    const v = adaptBodyForPlatform(body, 'wechat_mp', '效率');
    expect(v.body).toContain('\n\n'); expect(v.hashtags).toEqual([]);
  });
  it('多平台输出各一份且平台不重复', () => {
    expect(adaptForPlatforms(body, ['xhs', 'xhs', 'weibo']).map(v=>v.platform)).toEqual(['xhs','weibo']);
  });
  it('每一版都标出同一套改写规则版本，正文仍按平台不同', () => {
    const douyin = adaptBodyForPlatform(body, 'douyin', '效率');
    const mp = adaptBodyForPlatform(body, 'wechat_mp', '效率');
    expect(douyin.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
    expect(mp.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
    expect(douyin.notes.join(' ')).toContain(PLATFORM_ADAPT_RULE_VERSION);
    expect(douyin.body).not.toBe(mp.body);
  });
  it('小红书版本的标题和正文都落在上限内', () => {
    delete process.env.MARKET_REGION;
    const title = '工厂设备巡检表怎么设计，班组长才愿意每天填？这3个坑别踩';
    const body = `【本内容由 AI 生成】\n${'班组长每天填写巡检表。'.repeat(80)}`;
    const variant = adaptOnePlatform(body, 'xhs', '巡检', undefined, title);
    expect([...variant.title].length).toBeLessThanOrEqual(20);
    expect(variant.title.length).toBeGreaterThan(0);
    expect(variant.body.length).toBeLessThanOrEqual(1000);
    expect(variant.body).toContain('按小红书改写');
    expect(shortenToLimit(title, 20)).not.toBe(title);
    const douyin = adaptOnePlatform(body, 'douyin', '巡检', undefined, title);
    expect([...douyin.title].length).toBeLessThanOrEqual(50);
    expect(douyin.body.length).toBeLessThanOrEqual(300);
  });

  it('国际版的规则版本说明是英文', () => {
    const previous = process.env.MARKET_REGION;
    process.env.MARKET_REGION = 'global';
    try {
      const variant = adaptBodyForPlatform('AI generated\nA quiet desk.', 'tiktok', 'desk');
      expect(variant.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
      expect(variant.notes.join(' ')).toMatch(/Rewrite guide/);
      expect(variant.notes.join(' ')).not.toMatch(/[㐀-鿿]/);
    } finally {
      if (previous === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = previous;
    }
  });
});
