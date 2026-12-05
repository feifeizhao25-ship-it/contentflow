import { AIService, AI_UNAVAILABLE_MESSAGE, AI_UNAVAILABLE_MESSAGE_EN } from './ai.service';
import { fetchWithRetry, isTransientStatus, retryPolicyFrom, RetryPolicy } from './ai-retry';

/** P0-01：模型上游一次断连不能直接变成 500/502/503；失败要有明确、可重试的提示。 */

const FAST: RetryPolicy = { retries: 3, baseDelayMs: 0, maxDelayMs: 0, totalBudgetMs: 60_000 };

function ok(content = '正文') {
  return { ok: true, status: 200, json: async () => ({ model: 'm', choices: [{ message: { content } }], usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 } }) } as unknown as Response;
}
const status = (code: number) => ({ ok: false, status: code, text: async () => 'upstream body must never reach the client', json: async () => ({}) }) as unknown as Response;

/** 固定种子的伪随机数，让 30% 故障注入可复现。 */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function service(env: Record<string, unknown>) {
  const config = { get: jest.fn((key: string, fallback: unknown) => (key in env ? env[key] : fallback)) };
  return new AIService({} as never, config as never);
}

describe('fetchWithRetry', () => {
  it('retries transient statuses and network errors, then succeeds', async () => {
    const attempt = jest.fn().mockResolvedValueOnce(status(503)).mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok());
    const res = await fetchWithRetry(attempt, FAST);
    expect(res.ok).toBe(true);
    expect(attempt).toHaveBeenCalledTimes(4);
  });

  it('does not retry non-transient 4xx', async () => {
    for (const code of [400, 401, 403, 404, 422]) {
      const attempt = jest.fn().mockResolvedValue(status(code));
      const res = await fetchWithRetry(attempt, FAST);
      expect(res.status).toBe(code);
      expect(attempt).toHaveBeenCalledTimes(1);
    }
    expect([408, 409, 425, 429, 500, 502, 503, 504].every(isTransientStatus)).toBe(true);
    expect([200, 400, 401, 403, 404, 422].some(isTransientStatus)).toBe(false);
  });

  it('does not retry an unrelated exception', async () => {
    const attempt = jest.fn().mockRejectedValue(new RangeError('bug'));
    await expect(fetchWithRetry(attempt, FAST)).rejects.toThrow('bug');
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('gives back the last response (or error) when retries run out', async () => {
    const a = jest.fn().mockResolvedValue(status(502));
    expect((await fetchWithRetry(a, FAST)).status).toBe(502);
    expect(a).toHaveBeenCalledTimes(4);
    const b = jest.fn().mockRejectedValue(Object.assign(new Error('timed out'), { name: 'TimeoutError' }));
    await expect(fetchWithRetry(b, FAST)).rejects.toThrow('timed out');
    expect(b).toHaveBeenCalledTimes(4);
  });

  it('backs off exponentially (0.5s, 1s, 2s with jitter) and stops at the time budget', async () => {
    const delays: number[] = [];
    const attempt = jest.fn().mockResolvedValue(status(503));
    const policy: RetryPolicy = { retries: 3, baseDelayMs: 1, maxDelayMs: 8, totalBudgetMs: 60_000 };
    await fetchWithRetry(attempt, policy, (i) => delays.push(i.delayMs), () => 0.5);
    expect(delays).toEqual([1, 2, 4]);
    const tight = jest.fn().mockResolvedValue(status(503));
    await fetchWithRetry(tight, { retries: 3, baseDelayMs: 500, maxDelayMs: 8000, totalBudgetMs: 100 });
    expect(tight).toHaveBeenCalledTimes(1);
  });

  it('retries cannot be configured away (minimum 2)', () => {
    expect(retryPolicyFrom((k) => ({ AI_MAX_RETRIES: 0 } as Record<string, unknown>)[k]).retries).toBe(2);
    expect(retryPolicyFrom(() => undefined, 'production').baseDelayMs).toBe(500);
  });
});

describe('AIService upstream faults (mock only, no real model is called)', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('30% injected connection failures: user-facing failure rate stays under 2% (domestic, one provider)', async () => {
    const rnd = seeded(20261205);
    let upstreamCalls = 0;
    global.fetch = jest.fn(async () => {
      upstreamCalls++;
      const r = rnd();
      if (r < 0.15) throw new TypeError('fetch failed');
      if (r < 0.30) return status(503);
      return ok('可用正文');
    }) as never;
    const svc = service({ MARKET_REGION: 'cn', QWEN_API_KEY: 'qk' });
    const N = 1000;
    let failed = 0;
    for (let i = 0; i < N; i++) {
      try { await svc.generateText({ prompt: `测试${i}`, maxTokens: 50 }); } catch { failed++; }
    }
    expect(upstreamCalls).toBeGreaterThan(N);   // 确实重试了
    expect(failed / N).toBeLessThan(0.02);
    // 对照：没有重试时 N 次里约 30% 会失败（同一份随机序列的第一次尝试）。
    const rnd2 = seeded(20261205);
    let firstTryFail = 0;
    for (let i = 0; i < N; i++) if (rnd2() < 0.30) firstTryFail++;
    expect(firstTryFail / N).toBeGreaterThan(0.2);
  });

  it('30% injected failures on the international (OpenRouter) path as well', async () => {
    const rnd = seeded(7);
    global.fetch = jest.fn(async () => (rnd() < 0.3 ? status(502) : ok('Usable text'))) as never;
    const svc = service({ MARKET_REGION: 'global', OPENROUTER_API_KEY: 'k', OPENROUTER_CIRCUIT_FAILURES: 1000 });
    const N = 500;
    let failed = 0;
    for (let i = 0; i < N; i++) {
      try { await svc.generateText({ prompt: `test ${i}`, maxTokens: 50 }); } catch { failed++; }
    }
    expect(failed / N).toBeLessThan(0.02);
  });

  it('upstream down: 503 with a code and a plain message, never a 200 answer and never the upstream body', async () => {
    global.fetch = jest.fn().mockResolvedValue(status(503)) as never;
    const cn = service({ MARKET_REGION: 'cn', QWEN_API_KEY: 'qk' });
    await expect(cn.generateText({ prompt: '测试' })).rejects.toMatchObject({ status: 503, response: { message: AI_UNAVAILABLE_MESSAGE, error: 'AI_UNAVAILABLE' } });
    expect(global.fetch).toHaveBeenCalledTimes(4);
    const gl = service({ MARKET_REGION: 'global', OPENROUTER_API_KEY: 'k' });
    const err: any = await gl.generateText({ prompt: 'test' }).catch((e) => e);
    expect(err.status).toBe(503);
    expect(err.response).toEqual({ message: AI_UNAVAILABLE_MESSAGE_EN, error: 'AI_UNAVAILABLE' });
    expect(/[\u3400-\u9fff]/.test(AI_UNAVAILABLE_MESSAGE_EN)).toBe(false);
    expect(JSON.stringify(err.response)).not.toContain('upstream body');
  });

  it('a 401 from the provider is not retried (retrying cannot help and costs money)', async () => {
    global.fetch = jest.fn().mockResolvedValue(status(401)) as never;
    const svc = service({ MARKET_REGION: 'cn', QWEN_API_KEY: 'qk' });
    await expect(svc.generateText({ prompt: '测试' })).rejects.toMatchObject({ status: 503 });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('every attempt gets its own timeout signal', async () => {
    const signals = new Set<unknown>();
    global.fetch = jest.fn(async (_url: unknown, init: any) => { signals.add(init.signal); return signals.size < 3 ? status(503) : ok(); }) as never;
    await service({ MARKET_REGION: 'cn', QWEN_API_KEY: 'qk' }).generateText({ prompt: '测试' });
    expect(signals.size).toBe(3);
  });
});
