export const SAME_MINUTE_CONFLICT = '同一账号在这一分钟已有任务';

export function sameMinute(a: Date, b: Date): boolean {
  return Math.floor(a.getTime() / 60000) === Math.floor(b.getTime() / 60000);
}

export function rescheduleBlocked(status: string): boolean {
  return status === 'published' || status === 'manual_done';
}

export function findMinuteConflict(tasks: Array<{ id: string; accountId: string | null; at: Date | null }>, taskId: string, accountId: string | null, at: Date): boolean {
  if (!accountId) return false;
  return tasks.some((task) => task.id !== taskId && task.accountId === accountId && task.at && sameMinute(task.at, at));
}
