import { AIService, DOMESTIC_CHAT_ENDPOINTS } from './ai.service';
import { promptCacheKey, PromptResultCache } from './prompt-result-cache';

/**
 * 复算：缓存键只由市场、桩开关、模型、最大令牌、温度、路由和提示词原文决定。
 * 同一组输入的 SHA-256 必须相同；提示词差一个字就必须不同。
 * 例：prompt「台灯」与「台灯。」不是同一条，不能共用结果。
 */
describe('prompt result cache', () => {
  const base = { market: 'cn', stub: false, prompt: '台灯', maxTokens: 200, temperature: 0.7, route: undefined as string | undefined };

  it('same inputs share one key; a one-character prompt change does not', () => {
    const a = promptCacheKey(base);
    const b = promptCacheKey({ ...base });
    const c = promptCacheKey({ ...base, prompt: '台灯。' });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });

  it('does not keep a local stub result, and drops entries after the ttl', () => {
    const cache = new PromptResultCache(1000, 2);
    const key = promptCacheKey(base);
    cache.storeResult(key, {
      content: '示例',
      model: 'local-stub',
      provider: 'local',
      cost_amount: 0,
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
    expect(cache.read(key)).toBeNull();
    cache.storeResult(key, {
      content: '正文',
      model: 'deepseek-chat',
      provider: 'deepseek',
      cost_amount: 0.01,
      usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
    }, 1_000);
    expect(cache.read(key, 1_500)?.content).toBe('正文');
    expect(cache.read(key, 2_001)).toBeNull();
  });

  it('calls the domestic model once when the same prompt is asked twice', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '缓存正文' } }],
        usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
      }),
    });
    const previous = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;
    try {
      const config = { get: jest.fn((key: string, fallback: unknown) => (key === 'MARKET_REGION' ? 'cn' : key === 'DEEPSEEK_API_KEY' ? 'dk' : fallback)) };
      const service = new AIService({} as never, config as never);
      const first = await service.generateText({ prompt: '同一条提示' });
      const second = await service.generateText({ prompt: '同一条提示' });
      expect(first.content).toBe('缓存正文');
      expect(second.content).toBe('缓存正文');
      expect(second.provider).toBe('deepseek');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe(DOMESTIC_CHAT_ENDPOINTS.deepseek);
    } finally {
      global.fetch = previous;
    }
  });
});
