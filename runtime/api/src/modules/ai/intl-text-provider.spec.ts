import { AIService, DOMESTIC_CHAT_ENDPOINTS } from './ai.service';

function config(values: Record<string, string>) {
  return {
    get: jest.fn((key: string, fallback: unknown) => (key in values ? values[key] : fallback)),
  };
}

function service(values: Record<string, string>) {
  return new AIService({} as never, config(values) as never);
}

function chatOk(content: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
    }),
  };
}

describe('ContentFlow text defaults to DeepSeek', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it.each(['', 'deepseek', 'unset'] as const)('provider %p uses deepseek-chat and the OpenAI-compatible endpoint', async (provider) => {
    global.fetch = jest.fn().mockResolvedValue(chatOk('An English draft.')) as jest.Mock;
    const env: Record<string, string> = {
      MARKET_REGION: 'global',
      DEEPSEEK_API_KEY: 'dk-test',
      OPENROUTER_API_KEY: 'should-not-be-used',
      QWEN_API_KEY: 'should-not-be-used',
    };
    if (provider !== 'unset') env.INTL_TEXT_PROVIDER = provider;
    const result = await service(env).generateText({ prompt: 'Write a caption', route: 'bulk' });
    expect(result.provider).toBe('deepseek');
    expect(result.model).toBe('deepseek-chat');
    const [url, request] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe(DOMESTIC_CHAT_ENDPOINTS.deepseek);
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect(request.headers.Authorization).toBe('Bearer dk-test');
    const body = JSON.parse(request.body);
    expect(body.model).toBe('deepseek-chat');
    expect(body.messages[0]).toEqual({ role: 'system', content: 'Answer in English only.' });
    expect(String(url)).not.toContain('openrouter');
  });

  it('rewrite and review routes stay on DeepSeek instead of the domestic Qwen review route', async () => {
    global.fetch = jest.fn().mockResolvedValue(chatOk('Reviewed in English.')) as jest.Mock;
    const svc = service({ MARKET_REGION: 'global', DEEPSEEK_API_KEY: 'dk-test', QWEN_API_KEY: 'qk' });
    await svc.generateText({ prompt: 'Rewrite this draft', route: 'bulk' });
    await svc.generateText({ prompt: 'Review this draft', route: 'review' });
    const urls = (global.fetch as jest.Mock).mock.calls.map((call) => call[0]);
    expect(urls).toEqual([DOMESTIC_CHAT_ENDPOINTS.deepseek, DOMESTIC_CHAT_ENDPOINTS.deepseek]);
    for (const [, request] of (global.fetch as jest.Mock).mock.calls) {
      expect(JSON.parse(request.body).model).toBe('deepseek-chat');
    }
  });

  it('INTL_TEXT_PROVIDER=openrouter still uses the overseas route', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ model: 'vendor/model', choices: [{ message: { content: 'English' } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2, cost: 0 } }),
    }) as jest.Mock;
    const result = await service({
      MARKET_REGION: 'global',
      INTL_TEXT_PROVIDER: 'openrouter',
      OPENROUTER_API_KEY: 'or-test',
      DEEPSEEK_API_KEY: 'dk-test',
    }).generateText({ prompt: 'Write a caption' });
    expect(result.provider).toBe('openrouter');
    expect(String((global.fetch as jest.Mock).mock.calls[0][0])).toContain('openrouter.ai');
  });

  it('INTL_TEXT_PROVIDER=qwen uses the Qwen compatible endpoint', async () => {
    global.fetch = jest.fn().mockResolvedValue(chatOk('English from Qwen.')) as jest.Mock;
    const result = await service({
      MARKET_REGION: 'global',
      INTL_TEXT_PROVIDER: 'qwen',
      QWEN_API_KEY: 'qk',
      DEEPSEEK_API_KEY: 'dk',
    }).generateText({ prompt: 'Review this', route: 'review' });
    expect(result.provider).toBe('qwen');
    expect(result.model).toBe('qwen-flash');
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(DOMESTIC_CHAT_ENDPOINTS.qwen);
  });

  it('missing DeepSeek key fails in English and does not call a provider', async () => {
    global.fetch = jest.fn() as jest.Mock;
    await expect(service({ MARKET_REGION: 'global', OPENROUTER_API_KEY: 'or' }).generateText({ prompt: 'Hi', route: 'review' }))
      .rejects.toMatchObject({ response: { error: 'AI_NOT_CONFIGURED', message: 'The AI service is not configured. Set DEEPSEEK_API_KEY.' } });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
