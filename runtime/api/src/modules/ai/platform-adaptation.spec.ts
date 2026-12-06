import { PLATFORM_ADAPT_RULE_VERSION, PlatformNotAllowlistedError, adaptBodyForPlatform, adaptForPlatforms, enabledIntlPlatforms, platformAllowlistHttpBody } from './platform-adaptation';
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
  it('国际版的规则版本说明是英文', () => {
    const previous = process.env.MARKET_REGION;
    const previousList = process.env.INTL_PLATFORM_ALLOWLIST;
    process.env.MARKET_REGION = 'global';
    process.env.INTL_PLATFORM_ALLOWLIST = 'tiktok';
    try {
      const variant = adaptBodyForPlatform('AI generated\nA quiet desk.', 'tiktok', 'desk');
      expect(variant.rule_version).toBe(PLATFORM_ADAPT_RULE_VERSION);
      expect(variant.notes.join(' ')).toMatch(/Rewrite guide/);
      expect(variant.notes.join(' ')).not.toMatch(/[㐀-鿿]/);
    } finally {
      if (previous === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = previous;
      if (previousList === undefined) delete process.env.INTL_PLATFORM_ALLOWLIST;
      else process.env.INTL_PLATFORM_ALLOWLIST = previousList;
    }
  });

  describe('国际版平台白名单（默认关闭）', () => {
    const previous = process.env.MARKET_REGION;
    const previousList = process.env.INTL_PLATFORM_ALLOWLIST;
    beforeEach(() => {
      process.env.MARKET_REGION = 'global';
      delete process.env.INTL_PLATFORM_ALLOWLIST;
    });
    afterAll(() => {
      if (previous === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = previous;
      if (previousList === undefined) delete process.env.INTL_PLATFORM_ALLOWLIST;
      else process.env.INTL_PLATFORM_ALLOWLIST = previousList;
    });

    it('douyin 与 xhs 返回白名单错误，即使写进配置也不放行', () => {
      process.env.INTL_PLATFORM_ALLOWLIST = 'douyin,xhs,xiaohongshu,tiktok';
      expect(() => adaptBodyForPlatform('AI generated\nHello.', 'douyin', 'desk')).toThrow(PlatformNotAllowlistedError);
      expect(() => adaptBodyForPlatform('AI generated\nHello.', 'xhs', 'desk')).toThrow(PlatformNotAllowlistedError);
      expect(() => adaptBodyForPlatform('AI generated\nHello.', 'xiaohongshu', 'desk')).toThrow(PlatformNotAllowlistedError);
      const tiktok = adaptBodyForPlatform('AI generated\nHello.', 'tiktok', 'desk');
      expect(tiktok.notes.join(' ')).toMatch(/Rewrite guide/);
      expect(tiktok.notes.join(' ')).not.toMatch(/[㐀-鿿]/);
    });

    it('默认关闭：未配置时 tiktok、threads 和未知平台都不改写', () => {
      expect(enabledIntlPlatforms()).toEqual(new Set());
      for (const platform of ['tiktok', 'threads', 'instagram', 'mystery']) {
        expect(() => adaptForPlatforms('AI generated\nHello.', [platform])).toThrow(PlatformNotAllowlistedError);
      }
    });

    it('只放行配置里的候选平台，threads 打开后用英文规则', () => {
      process.env.INTL_PLATFORM_ALLOWLIST = ' threads , not-a-platform ';
      expect([...enabledIntlPlatforms()]).toEqual(['threads']);
      const variant = adaptBodyForPlatform('AI generated\nA short note.', 'Threads', 'desk');
      expect(variant.platform).toBe('Threads');
      expect(variant.body).toMatch(/Threads/);
      expect(variant.notes.join(' ')).not.toMatch(/[㐀-鿿]/);
      const http = platformAllowlistHttpBody(new PlatformNotAllowlistedError('douyin'));
      expect(http?.code).toBe('PLATFORM_NOT_ALLOWLISTED');
      expect(http?.message).not.toMatch(/[㐀-鿿]/);
      expect(http?.message).toMatch(/douyin/);
    });

    it('国内市场仍按中文平台改写，不受国际白名单影响', () => {
      delete process.env.MARKET_REGION;
      delete process.env.INTL_PLATFORM_ALLOWLIST;
      const variant = adaptBodyForPlatform('AI 生成：本文由人工智能生成\n第一段。', 'douyin', '效率');
      expect(variant.body).toContain('抖音');
    });
  });
});
