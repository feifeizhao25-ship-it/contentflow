/**
 * P0-01（模型上游一次断连就直接 500/502/503）：给模型上游调用加超时之外的「瞬时故障重试」。
 *
 * - 只重试瞬时故障：网络错误、超时、408/409/425/429、5xx；其他 4xx（鉴权、参数）重试只会同样失败，不重试。
 * - 指数退避：基数 × 2^n，带抖动，单次不超过上限；总耗时不超过预算，避免用户一直转圈。
 * - 次数用尽后原样返回最后一次的响应（或抛出最后一次的异常），由调用方决定换下一家还是报「暂不可用」。
 * - 失败的调用不计费、不扣额度：本函数不碰任何计量，调用方只在成功拿到内容后才记账（现有行为不变）。
 */
export interface RetryPolicy {
  /** 首次之外最多再试几次。 */
  retries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** 从第一次尝试开始算，超过就不再重试。 */
  totalBudgetMs: number;
}

export const DEFAULT_RETRIES = 3;
export const DEFAULT_BASE_DELAY_MS = 500;
export const DEFAULT_MAX_DELAY_MS = 8_000;
export const DEFAULT_TOTAL_BUDGET_MS = 60_000;

const TRANSIENT_STATUS = new Set([408, 409, 425, 429]);

export function isTransientStatus(status: number): boolean {
  return TRANSIENT_STATUS.has(status) || (status >= 500 && status <= 599);
}

export function retryPolicyFrom(get: (key: string, fallback?: unknown) => unknown, nodeEnv = process.env.NODE_ENV): RetryPolicy {
  const num = (key: string, fallback: number) => {
    const raw = get(key, undefined);
    if (raw === undefined || raw === null || raw === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return {
    // 下限 2：配成 0 或 1 等于没有重试，30% 上游故障下用户侧失败率会远高于 2%。
    retries: Math.max(2, Math.floor(num('AI_MAX_RETRIES', DEFAULT_RETRIES))),
    // 单测里不真的等待；线上默认 0.5 秒起步。
    baseDelayMs: num('AI_RETRY_BASE_DELAY_MS', nodeEnv === 'test' ? 0 : DEFAULT_BASE_DELAY_MS),
    maxDelayMs: num('AI_RETRY_MAX_DELAY_MS', DEFAULT_MAX_DELAY_MS),
    totalBudgetMs: num('AI_RETRY_TOTAL_BUDGET_MS', DEFAULT_TOTAL_BUDGET_MS),
  };
}

function isTransientError(error: unknown): boolean {
  // fetch 的网络错误是 TypeError；AbortSignal.timeout 触发 TimeoutError；手动取消是 AbortError。
  // 其余（例如调用方自己抛的业务异常）不当成瞬时故障。
  if (!(error instanceof Error)) return false;
  return error.name === 'TypeError' || error.name === 'TimeoutError' || error.name === 'AbortError' || /network|fetch failed|ECONN|ETIMEDOUT|EAI_AGAIN|socket/i.test(error.message);
}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

/**
 * `attempt` 每次调用都必须新建请求（包括新的 AbortSignal.timeout），不能复用上一次的信号。
 */
export async function fetchWithRetry(
  attempt: () => Promise<Response>,
  policy: RetryPolicy,
  onRetry?: (info: { attempt: number; reason: string; delayMs: number }) => void,
  random: () => number = Math.random,
): Promise<Response> {
  const startedAt = Date.now();
  for (let n = 0; ; n++) {
    let response: Response | undefined;
    let error: unknown;
    try {
      response = await attempt();
      if (response.ok || !isTransientStatus(response.status)) return response;
    } catch (e) {
      error = e;
      if (!isTransientError(e)) throw e;
    }
    const delayMs = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** n) * (0.75 + random() * 0.5);
    const outOfTime = Date.now() - startedAt + delayMs >= policy.totalBudgetMs;
    if (n >= policy.retries || outOfTime) {
      if (response) return response;
      throw error;
    }
    onRetry?.({ attempt: n + 1, reason: response ? `HTTP ${response.status}` : error instanceof Error ? error.name : 'error', delayMs });
    await sleep(delayMs);
  }
}
