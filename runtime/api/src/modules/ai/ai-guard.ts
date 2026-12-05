/**
 * P0-01：模型上游的熔断与每产品每日成本上限。两个开关默认关闭，金额默认留空，代码里不写任何默认金额。
 *
 * 环境变量（全部可选）：
 * - AI_CIRCUIT_BREAKER_ENABLED        true/1 才开启，默认关闭
 * - AI_CIRCUIT_FAILURE_THRESHOLD      连续失败几次后熔断（N），默认 5
 * - AI_CIRCUIT_OPEN_MS                熔断后快速失败多久（毫秒），默认 30000
 * - AI_PRODUCT_DAILY_COST_CAP_ENABLED true/1 才开启，默认关闭
 * - AI_PRODUCT_DAILY_COST_CAP         全产品（所有租户合计）每日上限，单位随市场（国内人民币 / 国际美元）；默认留空，
 *                                     开启但留空 = 不限制，并在日志里提示
 *
 * 说明：
 * - 这是在 main 已有的「租户每日预算」（AI_TENANT_DAILY_BUDGET_*，按租户）和「OpenRouter 熔断」（只管国际版 OpenRouter 线路，
 *   默认开启）之外的补充：全产品合计上限，以及覆盖国内直连线路的熔断。原有两项行为不变。
 * - 熔断状态在进程内；多实例部署时每个实例各算各的。
 * - 只统计「重试用尽后仍不可用」的失败（AI_UNAVAILABLE）；未配置密钥、参数错误等不算。
 */
export type ConfigGet = (key: string, fallback?: unknown) => unknown;

const TRUE = new Set(['1', 'true', 'yes', 'on']);

export function flagFrom(get: ConfigGet, key: string): boolean {
  const raw = get(key, undefined);
  if (raw === true) return true;
  return typeof raw === 'string' && TRUE.has(raw.trim().toLowerCase());
}

/** 空字符串 / 未设置 / 非数字 / 负数 都当作「未填」。 */
export function numberFrom(get: ConfigGet, key: string): number | undefined {
  const raw = get(key, undefined);
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export class CircuitOpenError extends Error {
  constructor(readonly retryAfterMs: number) {
    super('Model circuit is open');
    this.name = 'CircuitOpenError';
  }
}

export class AiCircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private trialInFlight = false;

  constructor(private readonly now: () => number = Date.now) {}

  static enabled(get: ConfigGet): boolean {
    return flagFrom(get, 'AI_CIRCUIT_BREAKER_ENABLED');
  }

  static settings(get: ConfigGet): { threshold: number; openMs: number } {
    const threshold = numberFrom(get, 'AI_CIRCUIT_FAILURE_THRESHOLD');
    const openMs = numberFrom(get, 'AI_CIRCUIT_OPEN_MS');
    return { threshold: threshold && threshold >= 1 ? Math.floor(threshold) : 5, openMs: openMs ?? 30_000 };
  }

  /** 熔断期内抛 CircuitOpenError（快速失败，不发起上游调用）；到期后放一个试探请求（半开）。 */
  beforeCall(get: ConfigGet): void {
    if (!AiCircuitBreaker.enabled(get) || this.openedAt === null) return;
    const { openMs } = AiCircuitBreaker.settings(get);
    const elapsed = this.now() - this.openedAt;
    if (elapsed < openMs) throw new CircuitOpenError(openMs - elapsed);
    if (this.trialInFlight) throw new CircuitOpenError(1000);
    this.trialInFlight = true;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
    this.trialInFlight = false;
  }

  /** 只在上游「重试用尽后仍不可用」时调用。返回本次是否触发了熔断。 */
  recordFailure(get: ConfigGet): boolean {
    if (!AiCircuitBreaker.enabled(get)) return false;
    const { threshold } = AiCircuitBreaker.settings(get);
    this.failures += 1;
    this.trialInFlight = false;
    if (this.failures >= threshold) {
      const opened = this.openedAt === null;
      this.openedAt = this.now();
      return opened;
    }
    return false;
  }

  /** 失败与上游无关（例如未配置）时，释放半开试探名额，不计入失败。 */
  releaseTrial(): void {
    this.trialInFlight = false;
  }
}
