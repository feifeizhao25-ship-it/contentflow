export const CLIP_QUOTA_MESSAGE = '今日智能切片费用已达上限，请明天再试，或联系管理员调整 CLIP_DAILY_COST_CAP_CNY。';
export const CLIP_SOURCE = 'video_clip';

export interface ClipCostBreakdown {
  minutes: number;
  clipCount: number;
  sttCny: number;
  renderCny: number;
  totalCny: number;
}

function positiveNumber(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function clipSttCnyPerMinute(env: Record<string, string | undefined> = process.env): number {
  return positiveNumber(env.CLIP_STT_CNY_PER_MINUTE, 0.15);
}

export function clipRenderCnyPerClip(env: Record<string, string | undefined> = process.env): number {
  return positiveNumber(env.CLIP_RENDER_CNY_PER_CLIP, 0.2);
}

export function clipDailyCapCny(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.CLIP_DAILY_COST_CAP_CNY);
  return Number.isFinite(n) && n > 0 ? n : 20;
}

export function estimateClipCostCny(
  durationSeconds: number,
  clipCount: number,
  env: Record<string, string | undefined> = process.env,
): ClipCostBreakdown {
  const minutes = Math.max(1, Math.ceil(Math.max(0, durationSeconds) / 60));
  const clips = Math.max(0, Math.floor(clipCount));
  const sttCny = round2(minutes * clipSttCnyPerMinute(env));
  const renderCny = round2(clips * clipRenderCnyPerClip(env));
  return { minutes, clipCount: clips, sttCny, renderCny, totalCny: round2(sttCny + renderCny) };
}

export function clipQuotaExceeded(spentCny: number, addCny: number, env: Record<string, string | undefined> = process.env): boolean {
  return spentCny + addCny > clipDailyCapCny(env) + 1e-9;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
