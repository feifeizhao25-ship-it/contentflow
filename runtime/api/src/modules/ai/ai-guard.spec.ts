import { ServiceUnavailableException } from '@nestjs/common';
import { AIService, AI_UNAVAILABLE_MESSAGE, AI_UNAVAILABLE_MESSAGE_EN } from './ai.service';
import { AiCircuitBreaker, CircuitOpenError, flagFrom, numberFrom } from './ai-guard';

/** P0-01：熔断与每产品每日成本上限。两个开关默认关闭，金额默认留空；这里的数字都只是测试用。 */

const getFrom = (env: Record<string, unknown>) => (key: string, fallback?: unknown) => (key in env ? env[key] : fallback);

describe('defaults', () => {
  it('both switches are off and every amount is empty when nothing is configured', () => {
    const get = getFrom({});
    expect(flagFrom(get, 'AI_CIRCUIT_BREAKER_ENABLED')).toBe(false);
    expect(flagFrom(get, 'AI_PRODUCT_DAILY_COST_CAP_ENABLED')).toBe(false);
    expect(numberFrom(get, 'AI_PRODUCT_DAILY_COST_CAP')).toBeUndefined();
    expect(numberFrom(getFrom({ AI_PRODUCT_DAILY_COST_CAP: '' }), 'AI_PRODUCT_DAILY_COST_CAP')).toBeUndefined();
    expect(numberFrom(getFrom({ AI_PRODUCT_DAILY_COST_CAP: 'abc' }), 'AI_PRODUCT_DAILY_COST_CAP')).toBeUndefined();
    expect(AiCircuitBreaker.settings(get)).toEqual({ threshold: 5, openMs: 30_000 });
  });
});

describe('AiCircuitBreaker', () => {
  const cfg = getFrom({ AI_CIRCUIT_BREAKER_ENABLED: 'true', AI_CIRCUIT_FAILURE_THRESHOLD: '3', AI_CIRCUIT_OPEN_MS: '20000' });

  it('opens after N failures, fast-fails during the window, lets one trial through, then recovers', () => {
    let t = 1000;
    const b = new AiCircuitBreaker(() => t);
    expect([b.recordFailure(cfg), b.recordFailure(cfg), b.recordFailure(cfg)]).toEqual([false, false, true]);
    expect(() => b.beforeCall(cfg)).toThrow(CircuitOpenError);
    t += 19_000;
    expect(() => b.beforeCall(cfg)).toThrow(CircuitOpenError);
    t += 2_000; // 过了 20 秒：放一个试探
    expect(() => b.beforeCall(cfg)).not.toThrow();
    expect(() => b.beforeCall(cfg)).toThrow(CircuitOpenError); // 试探还没结果，其余仍快速失败
    b.recordSuccess();
    expect(() => b.beforeCall(cfg)).not.toThrow();
  });

  it('a failed trial reopens the circuit', () => {
    let t = 0;
    const b = new AiCircuitBreaker(() => t);
    for (let i = 0; i < 3; i++) b.recordFailure(cfg);
    t += 21_000;
    b.beforeCall(cfg);
    b.recordFailure(cfg);
    expect(() => b.beforeCall(cfg)).toThrow(CircuitOpenError);
  });

  it('does nothing when the switch is off', () => {
    const off = getFrom({});
    const b = new AiCircuitBreaker();
    for (let i = 0; i < 20; i++) expect(b.recordFailure(off)).toBe(false);
    expect(() => b.beforeCall(off)).not.toThrow();
  });
});

function service(env: Record<string, unknown>, prisma: unknown = {}, market = 'cn') {
  const all = { MARKET_REGION: market, ...(market === 'cn' ? { QWEN_API_KEY: 'qk' } : { OPENROUTER_API_KEY: 'k' }), ...env };
  const config = { get: jest.fn((key: string, fallback: unknown) => (key in all ? (all as Record<string, unknown>)[key] : fallback)) };
  const svc = new AIService(prisma as never, config as never);
  return svc;
}

describe('AIService circuit breaker wiring', () => {
  const down = () => new ServiceUnavailableException({ message: AI_UNAVAILABLE_MESSAGE, error: 'AI_UNAVAILABLE' });

  it('is off by default: the upstream is called every time', async () => {
    const svc = service({});
    const inner = jest.spyOn(svc as never, 'generateTextUncached' as never).mockRejectedValue(down() as never);
    for (let i = 0; i < 12; i++) await expect(svc.generateText({ prompt: `p${i}` })).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(inner).toHaveBeenCalledTimes(12);
  });

  it('when on: after N failures it fails fast without calling the upstream, and recovers after the window', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T00:00:00Z'));
    try {
      const svc = service({ AI_CIRCUIT_BREAKER_ENABLED: 'true', AI_CIRCUIT_FAILURE_THRESHOLD: '2', AI_CIRCUIT_OPEN_MS: '10000' });
      const inner = jest.spyOn(svc as never, 'generateTextUncached' as never).mockRejectedValue(down() as never);
      for (let i = 0; i < 2; i++) await expect(svc.generateText({ prompt: `a${i}` })).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(inner).toHaveBeenCalledTimes(2);
      for (let i = 0; i < 5; i++) {
        await expect(svc.generateText({ prompt: `b${i}` })).rejects.toMatchObject({ response: { error: 'AI_UNAVAILABLE', message: AI_UNAVAILABLE_MESSAGE } });
      }
      expect(inner).toHaveBeenCalledTimes(2); // 快速失败，没有再打上游
      jest.setSystemTime(new Date('2026-12-05T00:00:11Z'));
      inner.mockResolvedValue({ content: 'ok', model: 'm', provider: 'qwen', latency_ms: 1, cost_amount: 0, usage: {} } as never);
      await expect(svc.generateText({ prompt: 'c' })).resolves.toMatchObject({ content: 'ok' });
      await expect(svc.generateText({ prompt: 'd' })).resolves.toMatchObject({ content: 'ok' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('not-configured and other non-upstream errors do not trip it', async () => {
    const svc = service({ AI_CIRCUIT_BREAKER_ENABLED: 'true', AI_CIRCUIT_FAILURE_THRESHOLD: '2' });
    const inner = jest.spyOn(svc as never, 'generateTextUncached' as never)
      .mockRejectedValue(new ServiceUnavailableException({ message: 'x', error: 'AI_NOT_CONFIGURED' }) as never);
    for (let i = 0; i < 6; i++) await expect(svc.generateText({ prompt: `n${i}` })).rejects.toMatchObject({ response: { error: 'AI_NOT_CONFIGURED' } });
    expect(inner).toHaveBeenCalledTimes(6);
  });

  it('the international market gets the English notice', async () => {
    const svc = service({ AI_CIRCUIT_BREAKER_ENABLED: 'true', AI_CIRCUIT_FAILURE_THRESHOLD: '1' }, {}, 'global');
    jest.spyOn(svc as never, 'generateTextUncached' as never).mockRejectedValue(
      new ServiceUnavailableException({ message: AI_UNAVAILABLE_MESSAGE_EN, error: 'AI_UNAVAILABLE' }) as never);
    await expect(svc.generateText({ prompt: 'g1' })).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(svc.generateText({ prompt: 'g2' })).rejects.toMatchObject({ response: { message: AI_UNAVAILABLE_MESSAGE_EN } });
  });
});

describe('product-wide daily cost cap', () => {
  const prismaWith = (spent: number) => ({ aIGeneration: { aggregate: jest.fn().mockResolvedValue({ _sum: { cost_amount: spent } }) } });

  it('does nothing and never queries the database while the switch is off', async () => {
    const prisma = prismaWith(1e9);
    await service({ AI_PRODUCT_DAILY_COST_CAP: '1' }, prisma).assertProductDailyCap(); // 金额填了但开关没开
    expect(prisma.aIGeneration.aggregate).not.toHaveBeenCalled();
  });

  it('switch on but amount empty: nothing is enforced', async () => {
    const prisma = prismaWith(1e9);
    await expect(service({ AI_PRODUCT_DAILY_COST_CAP_ENABLED: 'true' }, prisma).assertProductDailyCap()).resolves.toBeUndefined();
    expect(prisma.aIGeneration.aggregate).not.toHaveBeenCalled();
  });

  it('rejects once the product total reaches the cap, and sums across tenants', async () => {
    const prisma = prismaWith(12);
    const svc = service({ AI_PRODUCT_DAILY_COST_CAP_ENABLED: 'true', AI_PRODUCT_DAILY_COST_CAP: '10' }, prisma);
    await expect(svc.assertProductDailyCap()).rejects.toMatchObject({ response: { error: 'AI_PRODUCT_DAILY_LIMIT' } });
    const where = prisma.aIGeneration.aggregate.mock.calls[0][0].where;
    expect(where.tenant_id).toBeUndefined();
    // 合规拦截已经花掉的费用也计入产品日限额，避免被拦的调用从限额里漏掉。
    expect(where.status).toEqual({ in: ['success', 'compliance_blocked'] });
  });

  it('allows calls below the cap', async () => {
    const svc = service({ AI_PRODUCT_DAILY_COST_CAP_ENABLED: 'true', AI_PRODUCT_DAILY_COST_CAP: '10' }, prismaWith(9.99));
    await expect(svc.assertProductDailyCap()).resolves.toBeUndefined();
  });

  it('is checked before the per-tenant budget, with a market-language message', async () => {
    const cn = service({ AI_PRODUCT_DAILY_COST_CAP_ENABLED: 'true', AI_PRODUCT_DAILY_COST_CAP: '1' }, prismaWith(5), 'cn');
    await expect(cn.assertTenantDailyBudget('t1')).rejects.toMatchObject({ response: { error: 'AI_PRODUCT_DAILY_LIMIT', message: expect.stringMatching(/[\u4e00-\u9fff]/) } });
    const gl = service({ AI_PRODUCT_DAILY_COST_CAP_ENABLED: 'true', AI_PRODUCT_DAILY_COST_CAP: '1' }, prismaWith(5), 'global');
    await expect(gl.assertTenantDailyBudget('t1')).rejects.toMatchObject({ response: { message: 'The AI service has reached its daily limit. Please try again tomorrow.' } });
  });
});
