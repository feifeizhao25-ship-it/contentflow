export const VIRAL_LAB_SOURCE = 'viral_lab';
export const VIRAL_LAB_QUOTA_MESSAGE = '今日爆款诊断与复刻费用已达上限，请明天再试，或联系管理员调整 VIRAL_LAB_DAILY_COST_CAP_CNY。';

export interface ViralLabCostBreakdown {
  diagnoseCny: number;
  replicaCny: number;
  totalCny: number;
}

function positiveNumber(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function viralLabDiagnoseCny(env: Record<string, string | undefined> = process.env): number {
  return positiveNumber(env.VIRAL_LAB_DIAGNOSE_CNY, 0.08);
}

export function viralLabReplicaCnyPerPlatform(env: Record<string, string | undefined> = process.env): number {
  return positiveNumber(env.VIRAL_LAB_REPLICA_CNY_PER_PLATFORM, 0.04);
}

export function viralLabDailyCapCny(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.VIRAL_LAB_DAILY_COST_CAP_CNY);
  return Number.isFinite(n) && n > 0 ? n : 10;
}

export function estimateDiagnoseCostCny(
  usesModel: boolean,
  env: Record<string, string | undefined> = process.env,
): ViralLabCostBreakdown {
  const diagnoseCny = usesModel ? round2(viralLabDiagnoseCny(env)) : 0;
  return { diagnoseCny, replicaCny: 0, totalCny: diagnoseCny };
}

export function estimateReplicaCostCny(
  platformCount: number,
  usesModel: boolean,
  env: Record<string, string | undefined> = process.env,
): ViralLabCostBreakdown {
  const count = Math.max(0, Math.floor(platformCount));
  const replicaCny = usesModel ? round2(count * viralLabReplicaCnyPerPlatform(env)) : 0;
  return { diagnoseCny: 0, replicaCny, totalCny: replicaCny };
}

export function viralLabQuotaExceeded(
  spentCny: number,
  addCny: number,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return spentCny + addCny > viralLabDailyCapCny(env) + 1e-9;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
