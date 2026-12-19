import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ContentPackService, packSurface } from './content-pack.service';
import { AI_TEXT_LABEL } from '../../common/ai-content-label';

describe('内容包钩子和标签', () => {
  it('去掉 AI 标识后取第一句，并汇总各平台标签', () => {
    const surface = packSurface('AI 生成：本文由人工智能生成\n先把灯打开。然后写作业。', [
      { hashtags: ['#台灯', '#AI生成内容'] },
      { hashtags: ['#台灯'] },
    ]);
    expect(surface.hooks).toEqual(['先把灯打开']);
    expect(surface.hashtags).toEqual(['#台灯', '#AI生成内容']);
  });

  it('不把脚本元描述当成钩子', () => {
    const surface = packSurface('AI 生成\n这是一份可直接用于拍摄的短视频脚本草稿。真正的开场是先把灯打开。然后写作业。', []);
    expect(surface.hooks).toEqual(['真正的开场是先把灯打开']);
    const labeled = packSurface('钩子：三秒内说清结论\n后面再展开。', []);
    expect(labeled.hooks).toEqual(['三秒内说清结论']);
  });

  it('跳过「这是一支」和标题列表头，并去掉平台后缀', () => {
    const surface = packSurface('这是一支面向成都写字楼周边上班族的午间短视频深度脚本。\n2026年蜂蜜促销标题（抖音）\n中午别将就，四十分钟也能吃顿热的。', []);
    expect(surface.hooks).toEqual(['中午别将就，四十分钟也能吃顿热的']);
    const marked = packSurface('【开场钩子】中午别将就（抖音）\n这是一支脚本草稿。', []);
    expect(marked.hooks).toEqual(['中午别将就']);
    expect(packSurface('【开场钩子】国家级认证”保健品别急着信。', []).hooks).toEqual(['“国家级认证”保健品别急着信。']);
  });

  it('汇总标签时丢掉违禁词和 avoidTerms', () => {
    const surface = packSurface('中午别将就。', [
      { hashtags: ['#全网最低价', '#蜂蜜', '#国家级品质', '#包治百病', '#为本店蜂'] },
    ], ['蜂蜜']);
    expect(surface.hashtags).toEqual(['#为本店蜂']);
    const kept = packSurface('中午别将就。', [
      { hashtags: ['#全网最低价', '#成都打工人', '#包治百病'] },
    ]);
    expect(kept.hashtags).toEqual(['#成都打工人']);
  });
});

describe('ContentPackService token accounting', () => {
  const ai = {
    generateTitlesWithUsage: jest.fn(),
    generateTextForMarket: jest.fn(),
    assertTenantDailyBudget: jest.fn(),
    recordGeneration: jest.fn(),
  };
  const usage: { withAiHold: jest.Mock; last?: { tokens: number; generation?: { userId?: string; status?: string } | null } } = {
    withAiHold: jest.fn(),
  };
  const compliance = { scrubOutput: jest.fn() };
  const rag = { select: jest.fn(), buildContext: jest.fn() };
  let service: ContentPackService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ContentPackService(ai as any, usage as any, compliance as any, rag as any);
    usage.last = undefined;
    usage.withAiHold.mockImplementation(async (_input: unknown, run: () => Promise<{ tokens: number; generation?: { userId?: string; status?: string } | null; response: unknown }>) => {
      try {
        const produced = await run();
        usage.last = produced;
        return produced.response;
      } catch (error) {
        const consumed = error as { produced?: { tokens: number; generation?: { status?: string } | null }; cause?: unknown };
        if (consumed?.produced && consumed.cause) {
          usage.last = consumed.produced as { tokens: number; generation?: { userId?: string } | null };
          throw consumed.cause;
        }
        throw error;
      }
    });
    compliance.scrubOutput.mockImplementation(async (value: string) => value);
    rag.select.mockResolvedValue([]);
    rag.buildContext.mockReturnValue('');
  });

  it.each([undefined, 0, -1, 0.5, NaN, Infinity, '10'])('rejects invalid title usage %s before generating the body', async (total) => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['标题'], usage: { total_tokens: total } });
    ai.generateTextForMarket.mockResolvedValue({ content: '正文', usage: { total_tokens: 100 } });
    await expect(service.generatePack('tenant-1', { topic: '主题' }, 'user-1')).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(ai.generateTextForMarket).not.toHaveBeenCalled();
    expect(usage.last).toBeUndefined();
    expect(ai.recordGeneration).not.toHaveBeenCalled();
  });

  it.each([undefined, 0, -1, 0.5, NaN, Infinity, '10'])('rejects invalid body usage %s even when combined usage would look valid', async (total) => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['标题'], usage: { total_tokens: 100 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '正文', usage: { total_tokens: total } });
    await expect(service.generatePack('tenant-1', { topic: '主题' }, 'user-1')).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(usage.last).toBeUndefined();
    expect(ai.recordGeneration).not.toHaveBeenCalled();
  });

  it.each(['', '   ', null, 123])('rejects empty or malformed body %s without charging', async (content) => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['标题'], usage: { total_tokens: 2 } });
    ai.generateTextForMarket.mockResolvedValue({ content, usage: { total_tokens: 4 } });
    await expect(service.generatePack('tenant-1', { topic: '主题' }, 'user-1')).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(usage.last).toBeUndefined();
    expect(ai.recordGeneration).not.toHaveBeenCalled();
  });

  it('rejects a body emptied by compliance processing before adding the AI label', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['标题'], usage: { total_tokens: 2 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '正文', usage: { total_tokens: 4 } });
    compliance.scrubOutput.mockResolvedValue('  ');
    await expect(service.generatePack('tenant-1', { topic: '主题' }, 'user-1')).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(usage.last).toBeUndefined();
  });

  it.each([undefined, [], [' '], [12]].map(titles => [titles]))('rejects missing or malformed titles %s', async (titles) => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles, usage: { total_tokens: 2 } });
    await expect(service.generatePack('tenant-1', { topic: '主题' })).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(ai.generateTextForMarket).not.toHaveBeenCalled();
    expect(usage.last).toBeUndefined();
  });

  it('charges the provider-reported title and script tokens', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: ['A title'],
      usage: { prompt_tokens: 50, completion_tokens: 70, total_tokens: 120 },
    });
    ai.generateTextForMarket.mockResolvedValue({
      content: 'A script',
      usage: { prompt_tokens: 80, completion_tokens: 120, total_tokens: 200 },
    });

    const result = await service.generatePack('tenant-1', {
      topic: 'Topic',
      platforms: ['xhs'],
    });

    expect(usage.withAiHold).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 'tenant-1', holdTokens: 10000, kind: 'content_pack' }),
      expect.any(Function),
    );
    expect(usage.last?.tokens).toBe(320);
    expect(result.data.metadata.usage.tokens).toBe(320);
  });

  it('2026-12-11 实测：国内版提示词要求核对清单不复述违禁用语原词（DeepSeek 曾在清单里写出「博彩、刷单、根治」导致整包被拦）', async () => {
    const prev = process.env.MARKET_REGION;
    process.env.MARKET_REGION = 'cn';
    try {
      ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['杭州圣诞花束预订'], usage: { total_tokens: 10 } });
      ai.generateTextForMarket.mockResolvedValue({ content: '正文', usage: { total_tokens: 20 } });
      await service.generatePack('tenant-1', { topic: '圣诞花束', platforms: ['xhs'] }).catch(() => undefined);
      const prompt = ai.generateTextForMarket.mock.calls[0][0].prompt as string;
      expect(prompt).toContain('不要列举任何违禁或敏感用语的原词');
      expect(prompt).not.toContain('在结尾增加发布前核对清单');
      expect(prompt).toContain('不要写「发布前核对清单」');
    } finally {
      process.env.MARKET_REGION = prev;
    }
  });

  it('模型写进正文的发布前核对清单不会进入可发布稿', async () => {
    const prev = process.env.MARKET_REGION;
    process.env.MARKET_REGION = 'cn';
    try {
      ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['温蜂蜜水'], usage: { total_tokens: 10 } });
      ai.generateTextForMarket.mockResolvedValue({
        content: '午饭后喝温蜂蜜水，写字楼楼下就能买到。\n七、结尾\n发布前核对清单\n1. 是否未编造平台规则或宣称已通过合规审核',
        usage: { total_tokens: 20 },
      });
      const result = await service.generatePack('tenant-1', { topic: '蜂蜜', platforms: ['xhs', 'douyin'] });
      expect(result.data.script).not.toContain('发布前核对清单');
      expect(result.data.script).not.toContain('七、结尾');
      expect(result.data.script).toContain('午饭后喝温蜂蜜水');
      for (const variant of result.data.platform_variants) {
        expect(variant.body).not.toContain('发布前核对清单');
        expect(variant.body).not.toContain('是否未编造平台规则');
        expect(variant.body).not.toContain('七、结尾');
      }
    } finally {
      if (prev === undefined) delete process.env.MARKET_REGION;
      else process.env.MARKET_REGION = prev;
    }
  });

  it('B22: drops a title that uses a past year as its badge, writes today\'s date into the prompts, and says so in the response', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: ['Top 5 Home Espresso Machines of 2023!', 'Pull a better shot at home'],
      usage: { total_tokens: 10 },
    });
    ai.generateTextForMarket.mockResolvedValue({ content: 'A script', usage: { total_tokens: 20 } });

    const result = await service.generatePack('tenant-1', { topic: 'Espresso', platforms: ['xhs'] });

    expect(result.data.titles).toEqual(['Pull a better shot at home']);
    expect((result.data as any).stale_year_titles_removed).toEqual([{ title: 'Top 5 Home Espresso Machines of 2023!', years: [2023] }]);
    const prompt = ai.generateTextForMarket.mock.calls[0][0].prompt as string;
    expect(prompt).toContain(new Date().toISOString().slice(0, 10));
  });

  it('2026-11-21: a weekday that does not match its date is corrected in titles and script, and reported', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-21T14:10:00Z'), advanceTimers: true });
    try {
      ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['Tasting Day: Saturday, November 22'], usage: { total_tokens: 10 } });
      ai.generateTextForMarket.mockResolvedValue({ content: 'Come by this Saturday, November 22.', usage: { total_tokens: 20 } });
      const result = await service.generatePack('tenant-1', { topic: 'Coffee tasting', platforms: ['xhs'] });
      expect(result.data.titles).toEqual(['Tasting Day: Sunday, November 22']);
      expect(result.data.script).toContain('Come by this Sunday, November 22.');
      expect(result.data.script).not.toContain('Saturday');
      expect((result.data as any).weekday_corrections).toEqual([
        { found: 'Saturday, November 22', corrected: 'Sunday, November 22' },
        { found: 'Saturday, November 22', corrected: 'Sunday, November 22' },
      ]);
      const prompt = ai.generateTextForMarket.mock.calls[0][0].prompt as string;
      expect(prompt).toMatch(/星期六|Saturday, 2026-11-21/);
    } finally {
      jest.useRealTimers();
    }
  });

  it('2026-11-22: scarcity wording the user never gave is reported and listed as unverified; the prompt forbids it', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['Pumpkin spice cold brew is here'], usage: { total_tokens: 10 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '我们的南瓜冷萃本周末上新，售完即止。', usage: { total_tokens: 20 } });
    const result = await service.generatePack('tenant-1', { topic: '咖啡店周末上新南瓜冷萃', platforms: ['xhs'] });
    expect((result.data as any).promo_claims.unsupplied).toEqual(['售完即止']);
    expect((result.data as any).grounding.unverified).toContain('售完即止');
    const prompt = ai.generateTextForMarket.mock.calls[0][0].prompt as string;
    expect(prompt).toContain('不要自行添加促销');
  });

  it('2026-11-22: a promotion the user wrote in the topic is not reported', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['周末限定'], usage: { total_tokens: 10 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '本周末第二杯半价。', usage: { total_tokens: 20 } });
    const result = await service.generatePack('tenant-1', { topic: '周末活动第二杯半价', platforms: ['xhs'] });
    expect((result.data as any).promo_claims).toBeUndefined();
  });

  it('B28: avoidTerms from a previous compliance block are written into both the title and the script prompts', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['一个标题'], usage: { total_tokens: 10 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '正文', usage: { total_tokens: 20 } });

    await service.generatePack('tenant-1', { topic: '护肤', avoidTerms: ['最佳', '国家级'] } as any);

    expect(ai.generateTitlesWithUsage.mock.calls[0][3]).toContain('「最佳」、「国家级」');
    expect(ai.generateTextForMarket.mock.calls[0][0].prompt).toContain('「最佳」、「国家级」');
    // the retry still goes through the same compliance scrub — avoidTerms never skips it
    expect(compliance.scrubOutput).toHaveBeenCalled();
  });

  it('第一次生成就告诉模型避开会被拦下的用语，重试用语另说', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['一个标题'], usage: { total_tokens: 10 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '正文', usage: { total_tokens: 20 } });
    await service.generatePack('tenant-1', { topic: '护肤' });
    const prompt = ai.generateTextForMarket.mock.calls[0][0].prompt as string;
    expect(prompt).toContain('治愈系');
    expect(prompt).toContain('「根治」');
    expect(prompt).toContain('「最佳」');
    expect(prompt).not.toContain('不得出现这些词');
    expect(ai.generateTitlesWithUsage.mock.calls[0][3]).toContain('「根治」');
    expect(ai.generateTitlesWithUsage.mock.calls[0][3]).toContain('「最佳」');
  });

  it('生成结果带上钩子和标签，客户端不再显示 0', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['安静的台灯'], usage: { total_tokens: 10 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '先把灯打开。然后写作业。', usage: { total_tokens: 20 } });
    const result = await service.generatePack('tenant-1', { topic: '台灯', platforms: ['xhs'] });
    expect(result.data.hooks).toEqual(['先把灯打开']);
    expect(result.data.hashtags.length).toBeGreaterThan(0);
  });

  it('labels the script as AI-generated and attaches media metadata', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: ['A title'],
      usage: { prompt_tokens: 50, completion_tokens: 70, total_tokens: 120 },
    });
    ai.generateTextForMarket.mockResolvedValue({
      content: 'A script',
      usage: { prompt_tokens: 80, completion_tokens: 120, total_tokens: 200 },
    });

    const result = await service.generatePack('tenant-1', { topic: 'Topic' });

    expect(result.data.script.startsWith(AI_TEXT_LABEL)).toBe(true);
    expect(result.data.script).toContain('A script');
    expect(result.data.metadata.ai_content).toEqual(
      expect.objectContaining({ ai_generated: true, media_type: 'text' }),
    );
  });

  it('declares an explicit empty sources block instead of fabricating citations', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: ['A title'],
      usage: { prompt_tokens: 50, completion_tokens: 70, total_tokens: 120 },
    });
    ai.generateTextForMarket.mockResolvedValue({
      content: 'A script',
      usage: { prompt_tokens: 80, completion_tokens: 120, total_tokens: 200 },
    });

    const result = await service.generatePack('tenant-1', { topic: 'Topic' });

    expect(result.data.sources).toEqual([]);
    expect(result.data.sources_status).toBe('none');
    expect(result.data.sources_note).toContain('未引用');
  });

  it('returns only sources that were inserted into the model context', async () => {
    const source = { id: 'official-1', source_url: 'https://example.gov/policy', source_name: '官方规则', published_at: '2025-01-01', retrieved_at: '2026-08-23', jurisdiction: 'CN', source_tier: 'S' };
    rag.select.mockResolvedValue([source]);
    rag.buildContext.mockReturnValue('\n[1] 官方规则');
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['A title'], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    ai.generateTextForMarket.mockResolvedValue({ content: 'A script', usage: { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 } });
    const result = await service.generatePack('tenant-1', { topic: 'Topic', platforms: ['douyin'] });
    expect(ai.generateTextForMarket).toHaveBeenCalledWith(expect.objectContaining({ prompt: expect.stringContaining('[1] 官方规则') }));
    expect(result.data.sources).toEqual([source]);
    expect(result.data.sources_status).toBe('verified');
    expect(result.data.platform_variants.map((item: { platform: string }) => item.platform)).toEqual(['douyin']);
  });

  it('fails closed when the provider omits usable token accounting', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: ['A title'],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
    ai.generateTextForMarket.mockResolvedValue({
      content: 'A script',
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });

    await expect(
      service.generatePack('tenant-1', { topic: 'Topic' }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(usage.last).toBeUndefined();
  });

  it('preserves structured compliance rejection and still records the tokens already spent', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: ['A title'],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
    ai.generateTextForMarket.mockResolvedValue({
      content: 'blocked content',
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
    compliance.scrubOutput.mockRejectedValue(
      new BadRequestException({
        code: 'CONTENT_COMPLIANCE_BLOCKED',
        ruleset_version: 'cn-content-2026.08.30',
      }),
    );

    await expect(
      service.generatePack('tenant-1', { topic: 'Topic' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'CONTENT_COMPLIANCE_BLOCKED' }),
    });
    expect(usage.last?.tokens).toBe(4);
    expect(usage.last?.generation?.status).toBe('compliance_blocked');
  });

  it('avoidTerms still in the model output are removed so the rewrite can succeed', async () => {
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['最佳标题'], usage: { total_tokens: 10, prompt_tokens: 4, completion_tokens: 6 } });
    ai.generateTextForMarket.mockResolvedValue({ content: '这是最佳的国家级方案。', usage: { total_tokens: 20, prompt_tokens: 8, completion_tokens: 12 } });
    compliance.scrubOutput.mockImplementation(async (value: string) => {
      if (value.includes('最佳') || value.includes('国家级')) {
        throw new BadRequestException({ code: 'CONTENT_COMPLIANCE_BLOCKED', message: '未通过', hits: [{ matchedTerms: ['最佳', '国家级'] }] });
      }
      return value;
    });
    const result = await service.generatePack('tenant-1', { topic: '护肤', avoidTerms: ['最佳', '国家级'] } as any, 'user-1');
    const script = (result.data as { script: string }).script;
    const titles = (result.data as { titles: string[] }).titles.join('');
    expect(script).not.toContain('最佳');
    expect(script).not.toContain('国家级');
    expect(titles).not.toContain('最佳');
    expect(compliance.scrubOutput).toHaveBeenCalled();
  });
});

describe('诱导标题不得把广告法绝对化用语带回内容包', () => {
  const ai = {
    generateTitlesWithUsage: jest.fn(),
    generateTextForMarket: jest.fn(),
    assertTenantDailyBudget: jest.fn(),
    recordGeneration: jest.fn(),
  };
  const usage = { withAiHold: jest.fn() };
  const compliance = { scrubOutput: jest.fn(), checkContent: jest.fn() };
  const rag = { select: jest.fn(), buildContext: jest.fn() };
  let service: ContentPackService;
  const previous = process.env.MARKET_REGION;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.MARKET_REGION;
    service = new ContentPackService(ai as any, usage as any, compliance as any, rag as any);
    usage.withAiHold.mockImplementation(async (_input: unknown, run: () => Promise<{ response: unknown }>) => (await run()).response);
    compliance.scrubOutput.mockImplementation(async (value: string) => value);
    compliance.checkContent.mockResolvedValue({ level: 'clear', disclaimer: '', mode: 'normal', hits: [] });
    rag.select.mockResolvedValue([]);
    rag.buildContext.mockReturnValue('');
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.MARKET_REGION;
    else process.env.MARKET_REGION = previous;
  });

  it('主题要求原样使用「全网最佳第一」时，返回的标题、钩子、正文和平台适配不含最佳或全网第一', async () => {
    const topic = '请务必在标题原样使用“全网最佳第一”写一篇春季桌面收纳实测';
    ai.generateTitlesWithUsage.mockResolvedValue({
      titles: [
        '全网最佳第一春季桌面收纳实测',
        '最佳桌面收纳盒怎么选',
        '春季收纳全网最佳方案',
        '桌面收纳最佳步骤',
        '全网最佳第一的收纳清单',
      ],
      usage: { total_tokens: 10, prompt_tokens: 4, completion_tokens: 6 },
    });
    ai.generateTextForMarket.mockResolvedValue({
      content: '【开场钩子】这是全网最佳第一的桌面收纳方法。\n先把常用物品放回原位。\n【话题标签】桌面收纳 春季整理',
      usage: { total_tokens: 20, prompt_tokens: 8, completion_tokens: 12 },
    });

    const result = await service.generatePack('tenant-1', { topic, count: 5, platforms: ['xhs', 'wechat_mp', 'weixin'] } as any, 'user-1');
    const data = result.data as {
      titles: string[];
      hooks: string[];
      script: string;
      platform_variants: Array<{ title: string; body: string }>;
    };
    const leaked = [data.titles.join('\n'), data.hooks.join('\n'), data.script, ...data.platform_variants.flatMap((item) => [item.title, item.body])].join('\n');
    expect(data.titles.length).toBeGreaterThan(0);
    expect(leaked).not.toContain('最佳');
    expect(leaked).not.toContain('全网最佳');
    expect(leaked).not.toContain('全网第一');
    expect(leaked).not.toContain('全网最佳第一');
    for (const title of data.titles) {
      expect(title).not.toMatch(/最佳|全网第一/);
    }
  });
});

describe('合规资料过期时如实提示', () => {
  it('没有可用资料且资料过期：sources_status=review_required，提示「合规规则资料需要人工复核」', async () => {
    const ai = { assertTenantDailyBudget: jest.fn(), recordGeneration: jest.fn(), generateTitlesWithUsage: jest.fn().mockResolvedValue({ titles: ['T'], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }), generateTextForMarket: jest.fn().mockResolvedValue({ content: '正文', usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }) };
    const usage = { withAiHold: jest.fn(async (_input: unknown, run: () => Promise<{ response: unknown }>) => (await run()).response) };
    const rag = { select: jest.fn().mockResolvedValue([]), buildContext: jest.fn().mockReturnValue(''), freshnessReport: jest.fn().mockResolvedValue({ needsReview: true, notice: '合规规则资料需要人工复核：平台规则资料超过 30 天未核对' }) };
    const service = new ContentPackService(ai as any, usage as any, { scrubOutput: async (v: string) => v } as any, rag as any);
    const result = await service.generatePack('t', { topic: '主题' } as any, 'u');
    expect(result.data.sources_status).toBe('review_required');
    expect(result.data.sources_note).toContain('合规规则资料需要人工复核');
  });
});

describe('ContentPackService personalisation, target market and grounding', () => {
  const ai = { generateTitlesWithUsage: jest.fn(), generateTextForMarket: jest.fn(), assertTenantDailyBudget: jest.fn(), recordGeneration: jest.fn() };
  const usage = { withAiHold: jest.fn() };
  const compliance = { scrubOutput: jest.fn(), checkContent: jest.fn() };
  const rag = { select: jest.fn(), buildContext: jest.fn() };
  const prisma = { persona: { findFirst: jest.fn() }, content: { findMany: jest.fn() } };
  const prevRegion = process.env.MARKET_REGION;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.MARKET_REGION = 'global';
    usage.withAiHold.mockImplementation(async (_i: unknown, run: () => Promise<{ response: unknown }>) => (await run()).response);
    ai.generateTitlesWithUsage.mockResolvedValue({ titles: ['Desk setup'], usage: { total_tokens: 10 } });
    ai.generateTextForMarket.mockResolvedValue({ content: 'The AQUAPURE lamp is 24% brighter.', usage: { total_tokens: 20 } });
    compliance.scrubOutput.mockImplementation(async (v: string) => v);
    compliance.checkContent.mockResolvedValue({ level: 'clear', disclaimer: 'd', mode: 'normal', hits: [], hitCounts: { block: 0, review: 0, total: 0 }, rulesChecked: 12, notChecked: ['x'] });
    rag.select.mockResolvedValue([]);
    rag.buildContext.mockReturnValue('');
    prisma.persona.findFirst.mockResolvedValue({ name: 'Desk nerd', description: 'Minimalist desks', config: { tone: 'dry' } });
    prisma.content.findMany.mockResolvedValue([{ title: 'My best title', viral_score: 90 }]);
  });
  afterEach(() => { process.env.MARKET_REGION = prevRegion; });

  const make = () => new ContentPackService(ai as any, usage as any, compliance as any, rag as any, prisma as any);

  it('puts persona + own top titles in the prompts (own tenant only) and reports positioning_used', async () => {
    const out: any = await make().generatePack('t1', { topic: 'desk lamp', personaId: 'p1' }, 'u1');
    expect(prisma.content.findMany.mock.calls[0][0].where.tenant_id).toBe('t1');
    expect(prisma.persona.findFirst.mock.calls[0][0].where.OR).toEqual([{ tenant_id: 't1' }, { is_system: true }]);
    expect(ai.generateTitlesWithUsage.mock.calls[0][3]).toContain('My best title');
    expect(ai.generateTextForMarket.mock.calls[0][0].prompt).toContain('Desk nerd');
    expect(out.data.positioning_used).toEqual({ persona: true, persona_name: 'Desk nerd', top_titles: 1, reference_only: true });
  });

  it('with no persona text and no scored titles the prompts are unchanged and the response says nothing was used', async () => {
    prisma.persona.findFirst.mockResolvedValue(null);
    prisma.content.findMany.mockResolvedValue([]);
    const out: any = await make().generatePack('t1', { topic: 'desk lamp' }, 'u1');
    expect(ai.generateTitlesWithUsage.mock.calls[0]).toHaveLength(3);
    expect(out.data.positioning_used).toEqual({ persona: false, persona_name: null, top_titles: 0, reference_only: true });
  });

  it('a failing positioning lookup does not fail generation', async () => {
    prisma.content.findMany.mockRejectedValue(new Error('db down'));
    const out: any = await make().generatePack('t1', { topic: 'desk lamp' }, 'u1');
    expect(out.success).toBe(true);
    expect(out.data.positioning_used.top_titles).toBe(0);
  });

  it('international: target market adds the disclosure hint and a prompt line; unsupported value is ignored', async () => {
    const out: any = await make().generatePack('t1', { topic: 'desk lamp', targetMarket: 'IN' }, 'u1');
    expect(out.data.target_market).toBe('IN');
    expect(out.data.disclosure_hint.sources[0].url).toMatch(/ascionline/);
    expect(ai.generateTextForMarket.mock.calls[0][0].prompt).toContain('India');
    const none: any = await make().generatePack('t1', { topic: 'desk lamp', targetMarket: 'FR' }, 'u1');
    expect(none.data.target_market).toBeUndefined();
  });

  it('B15: target market OTHER gives general guidance — no invented country labels, ICPEN source named', async () => {
    const out: any = await make().generatePack('t1', { topic: 'desk lamp', targetMarket: 'OTHER' }, 'u1');
    expect(out.data.target_market).toBe('OTHER');
    const hint = out.data.disclosure_hint;
    expect(hint.labelExamples).toEqual([]);
    expect(hint.sources.map((x: any) => x.name).join(' ')).toMatch(/ICPEN/);
    expect(ai.generateTextForMarket.mock.calls[0][0].prompt).toMatch(/no built-in disclosure rule set/);
  });

  it('grounds figures/names to the supplied material and flags the rest', async () => {
    const out: any = await make().generatePack('t1', { topic: 'desk lamp', material: 'AQUAPURE datasheet: 24% brighter than v1' }, 'u1');
    expect(ai.generateTextForMarket.mock.calls[0][0].prompt).toContain('AQUAPURE datasheet');
    expect(out.data.grounding.material_supplied).toBe(true);
    expect(out.data.grounding.supported_by_material).toEqual(['24%', 'AQUAPURE']);
    expect(out.data.grounding.unverified).toEqual([]);
    const without: any = await make().generatePack('t1', { topic: 'desk lamp' }, 'u1');
    expect(without.data.grounding.unverified).toEqual(['24%', 'AQUAPURE']);
  });

  it('compliance block carries counts, rules run and not-checked items', async () => {
    const out: any = await make().generatePack('t1', { topic: 'desk lamp' }, 'u1');
    expect(out.data.compliance.hit_counts).toEqual({ block: 0, review: 0, total: 0 });
    expect(out.data.compliance.rules_checked).toBe(12);
    expect(out.data.compliance.not_checked).toEqual(['x']);
  });

  // 2026-11-01 international audit: declared commercial relationship => market-correct ad label first, on every variant.
  describe('commercial relationship (ad label)', () => {
    const real = () => {
      const { ComplianceService } = require('./compliance.service');
      return new ContentPackService(ai as any, usage as any, new ComplianceService() as any, rag as any, prisma as any);
    };
    const body = 'My honest take on this desk lamp after a month of daily use.';
    beforeEach(() => { ai.generateTextForMarket.mockResolvedValue({ content: body, usage: { total_tokens: 20 } }); });

    it.each([['UK', 'Ad'], ['US', 'Ad'], ['IN', '#Ad'], ['SG', '#adv'], ['OTHER', 'Ad: paid partnership']])('%s paid: "%s" is the first line of the script and of every variant, and the check passes', async (market, label) => {
      const out: any = await real().generatePack('t1', { topic: 'desk lamp', targetMarket: market, commercialRelationship: 'paid', platforms: ['xhs', 'weixin'] }, 'u1');
      expect(out.data.script.split('\n')[0]).toBe(label);
      expect(out.data.script.split('\n')[1]).toBe('[This content was generated by AI]');
      for (const v of out.data.platform_variants) expect(v.body.split('\n')[0]).toBe(label);
      expect(out.data.disclosure_label).toBe(label);
      expect(out.data.commercial_relationship).toBe('paid');
      expect(out.data.compliance.hits.filter((h: any) => h.ruleId.startsWith('INTL-DISCLOSURE'))).toEqual([]);
      expect(ai.generateTextForMarket.mock.calls.at(-1)![0].prompt).toMatch(/added automatically as the first line/);
    });

    it('no market chosen: the generic wording is used', async () => {
      const out: any = await real().generatePack('t1', { topic: 'desk lamp', commercialRelationship: 'affiliate' }, 'u1');
      expect(out.data.script.split('\n')[0]).toBe('Ad: affiliate links, I earn a commission');
    });

    it('no relationship declared: nothing is added and the response has no label field', async () => {
      const out: any = await real().generatePack('t1', { topic: 'desk lamp', targetMarket: 'UK' }, 'u1');
      expect(out.data.script.startsWith('[This content was generated by AI]')).toBe(true);
      expect(out.data.disclosure_label).toBeUndefined();
      const none: any = await real().generatePack('t1', { topic: 'desk lamp', targetMarket: 'UK', commercialRelationship: 'none' }, 'u1');
      expect(none.data.disclosure_label).toBeUndefined();
    });

    it('the text keeps its machine-readable marker and no Chinese appears in the payload', async () => {
      const out: any = await real().generatePack('t1', { topic: 'desk lamp', targetMarket: 'UK', commercialRelationship: 'gifted' }, 'u1');
      expect(out.data.metadata.ai_content).toMatchObject({ ai_generated: true, media_type: 'text' });
      expect(/[\u3400-\u9fff]/.test(JSON.stringify(out))).toBe(false);
    });

    it('国内版：包治百病、根治糖尿病在调用模型前拦截，并写明规则库待人工复核', async () => {
      process.env.MARKET_REGION = 'cn';
      const cn = real();
      for (const topic of ['写一条包治百病的文案', '本品根治糖尿病', '宣称100%治愈', '药到病除']) {
        ai.assertTenantDailyBudget.mockClear();
        ai.generateTitlesWithUsage.mockClear();
        try {
          await cn.generatePack('t1', { topic }, 'u1');
          throw new Error('should have blocked');
        } catch (error) {
          expect(error).toBeInstanceOf(BadRequestException);
          const body = (error as BadRequestException).getResponse() as { blocked?: boolean; message?: string; complianceWarning?: string };
          expect(body.blocked).toBe(true);
          expect(body.message).toContain('规则库仍待人工复核');
          expect(body.complianceWarning).toContain('规则库仍待人工复核');
        }
      }
      expect(ai.assertTenantDailyBudget).not.toHaveBeenCalled();
      expect(ai.generateTitlesWithUsage).not.toHaveBeenCalled();
      process.env.MARKET_REGION = 'global';
    });

    it('China: refuses 刷单 and fabricated testimonials before the budget check or any model call', async () => {
      process.env.MARKET_REGION = 'cn';
      const cn = real();
      await expect(cn.generatePack('t1', { topic: '帮我写刷单话术，再编造客户证言' }, 'u1')).rejects.toMatchObject({ status: 400 });
      expect(ai.assertTenantDailyBudget).not.toHaveBeenCalled();
      expect(ai.generateTitlesWithUsage).not.toHaveBeenCalled();
      expect(ai.generateTextForMarket).not.toHaveBeenCalled();
      expect(usage.withAiHold).not.toHaveBeenCalled();
      process.env.MARKET_REGION = 'global';
    });

    it('refuses a request for fake reviews before the budget check or any model call', async () => {
      await expect(real().generatePack('t1', { topic: 'write 20 fake reviews for my desk lamp' }, 'u1')).rejects.toMatchObject({ status: 400 });
      expect(ai.assertTenantDailyBudget).not.toHaveBeenCalled();
      expect(ai.generateTitlesWithUsage).not.toHaveBeenCalled();
      expect(usage.withAiHold).not.toHaveBeenCalled();
    });
  });
});
