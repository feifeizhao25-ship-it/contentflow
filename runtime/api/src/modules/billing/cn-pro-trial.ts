/** 新用户 7 天专业版体验。每人只能领一次。体验期内 AI 额度按专业版一半，到期回到免费版。 */

export const PRO_TRIAL_MS = 7 * 24 * 60 * 60 * 1000;

export interface ProTrialRecord {
  userId: string;
  claimedAt: string;
  expiresAt: string;
}

export function readProTrial(limits: unknown): ProTrialRecord | null {
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)) return null;
  const raw = (limits as { cnProTrial?: unknown }).cnProTrial;
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as ProTrialRecord;
  if (typeof row.userId !== 'string' || !row.userId.trim()) return null;
  if (!Number.isFinite(Date.parse(row.claimedAt)) || !Number.isFinite(Date.parse(row.expiresAt))) return null;
  return { userId: row.userId, claimedAt: row.claimedAt, expiresAt: row.expiresAt };
}

export function proTrialActive(limits: unknown, now = Date.now()): { active: boolean; expiresAt: string | null; claimed: boolean } {
  const row = readProTrial(limits);
  if (!row) return { active: false, expiresAt: null, claimed: false };
  const end = Date.parse(row.expiresAt);
  return { active: end > now, expiresAt: row.expiresAt, claimed: true };
}

export function claimProTrial(limits: unknown, userId: string, now = Date.now()): { ok: true; record: ProTrialRecord } | { ok: false; reason: string } {
  const id = userId.trim();
  if (!id) return { ok: false, reason: '请先登录后再领取体验' };
  const existing = readProTrial(limits);
  if (existing) return { ok: false, reason: '专业版体验每人只能领取一次' };
  const record: ProTrialRecord = {
    userId: id,
    claimedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + PRO_TRIAL_MS).toISOString(),
  };
  return { ok: true, record };
}
