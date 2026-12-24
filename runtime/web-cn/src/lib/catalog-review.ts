/**
 * 技能与规则人工审核：筛选、提交校验和前台状态。
 * 复核人姓名只接受调用方传入的字符串，这里不提供默认人名。
 */

export type CatalogKind = 'skill' | 'rule';
export type AdminStatusLabel = '待审核' | '已通过' | '需修改';
export type StatusFilter = '全部' | AdminStatusLabel;

export function isWorkspaceAdmin(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export function reviewSubmitError(input: { reviewerName: string; decision: string }): string | null {
  if (!input.reviewerName.trim()) return '请填写真实复核人姓名';
  if (input.decision !== '通过' && input.decision !== '退回修改') return '请选择通过或退回修改';
  return null;
}

export function filterReviewItems<T extends { kind: string; status_label: string }>(
  items: T[],
  kind: CatalogKind,
  status: StatusFilter,
): T[] {
  return items.filter((item) => item.kind === kind && (status === '全部' || item.status_label === status));
}

/** 未带人工通过记录的条目一律显示待审核，包括退回修改。 */
export function humanReviewView(entry: {
  human_review_status?: string | null;
  human_reviewed_at?: string | null;
}): { label: '待审核' | '已通过人工审核' | '已启用'; date: string | null } {
  if (entry.human_review_status === '已启用') {
    return { label: '已启用', date: entry.human_reviewed_at ?? null };
  }
  if (entry.human_review_status === '已通过人工审核' && entry.human_reviewed_at) {
    return { label: '已通过人工审核', date: entry.human_reviewed_at };
  }
  return { label: '待审核', date: null };
}

export function formatReviewDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const text = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${text}（北京时间）`;
}

export function publicReviewCounts(summary: { total?: number; approved?: number } | null | undefined): { pending: number; approved: number } | null {
  if (!summary || !Number.isInteger(summary.total) || !Number.isInteger(summary.approved)) return null;
  if ((summary.total ?? 0) < (summary.approved ?? 0)) return null;
  return { pending: (summary.total ?? 0) - (summary.approved ?? 0), approved: summary.approved ?? 0 };
}
