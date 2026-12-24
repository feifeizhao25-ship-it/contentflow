/**
 * 技能与规则的人工审核状态。
 * 没有真人提交的姓名和时间时，一律视为待审核。这里不填默认人名。
 */
import { humanReviewerName } from '../ai/compliance/compliance-rule.record';

export type ReviewDecision = 'approved' | 'changes_requested';
export type AdminStatus = 'pending' | ReviewDecision;

export interface StoredReview {
  status?: string | null;
  reviewer_name?: string | null;
  reviewed_at?: Date | string | null;
  note?: string | null;
}

export interface AdminReviewView {
  status: AdminStatus;
  status_label: '待审核' | '已通过' | '需修改';
  reviewer_name: string | null;
  reviewed_at: string | null;
  note: string | null;
}

const EMPTY_ADMIN: AdminReviewView = {
  status: 'pending',
  status_label: '待审核',
  reviewer_name: null,
  reviewed_at: null,
  note: null,
};

export function acceptReviewerName(value: unknown): string | null {
  const name = humanReviewerName(value);
  return name || null;
}

export function parseDecision(value: unknown): ReviewDecision | null {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '通过') return 'approved';
  if (text === '退回修改') return 'changes_requested';
  return null;
}

export function cleanNote(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const note = value.trim();
  return note ? note : null;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function cleanStoredNote(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const note = value.trim();
  return note ? note : null;
}

/** 库里的状态只有在同时具备真人姓名和审核时间时才算数。 */
export function adminReviewView(record: StoredReview | null | undefined): AdminReviewView {
  if (!record) return EMPTY_ADMIN;
  const name = humanReviewerName(record.reviewer_name);
  const reviewedAt = toIso(record.reviewed_at);
  if (!name || !reviewedAt) return EMPTY_ADMIN;
  if (record.status === 'approved') {
    return { status: 'approved', status_label: '已通过', reviewer_name: name, reviewed_at: reviewedAt, note: cleanStoredNote(record.note) };
  }
  if (record.status === 'changes_requested') {
    return { status: 'changes_requested', status_label: '需修改', reviewer_name: name, reviewed_at: reviewedAt, note: cleanStoredNote(record.note) };
  }
  return EMPTY_ADMIN;
}

/** 产品负责人授权启用的技能，前台显示已启用，不编造审核人姓名。 */
export const OWNER_APPROVED_SKILL_STATUS = '已启用' as const;

/** 前台只认人工通过。退回修改和缺姓名的记录仍是待审核。 */
export function publicReviewLabel(record: StoredReview | null | undefined): {
  human_review_status: '待审核' | '已通过人工审核';
  human_reviewed_at: string | null;
} {
  const view = adminReviewView(record);
  if (view.status !== 'approved' || !view.reviewed_at) {
    return { human_review_status: '待审核', human_reviewed_at: null };
  }
  return { human_review_status: '已通过人工审核', human_reviewed_at: view.reviewed_at };
}

export function applyPublicSkillReview<T extends { review_status?: string; enabled?: boolean; authorization?: string }>(
  skill: T,
  reviewedAt: string | undefined,
): T & { review_status: '待审核' | '已通过人工审核' | '已启用'; human_reviewed_at: string | null } {
  if (skill.enabled && skill.authorization === 'owner_approved') {
    return { ...skill, review_status: OWNER_APPROVED_SKILL_STATUS, human_reviewed_at: reviewedAt ?? null };
  }
  if (!reviewedAt) return { ...skill, review_status: '待审核', human_reviewed_at: null };
  return { ...skill, review_status: '已通过人工审核', human_reviewed_at: reviewedAt };
}

export function decisionLabel(decision: string): string {
  if (decision === 'approved') return '通过';
  if (decision === 'changes_requested') return '退回修改';
  return '记录';
}
