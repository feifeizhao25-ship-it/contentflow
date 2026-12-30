import { platformName } from './platforms';

export type QueueStatus = 'queued' | 'reminded' | 'filling' | 'awaiting_human' | 'published' | 'cancelled';

export interface QueueTask {
  id: string;
  accountId: string;
  platform: string;
  title: string;
  status: QueueStatus;
  createdAt: number;
  remindAt: number;
  intervalMinutes: number;
}

export interface SchedulerOptions {
  intervalMinutes?: number;
  now?: () => number;
}

const DEFAULT_INTERVAL = 15;
const MIN_INTERVAL = 5;
const MAX_INTERVAL = 180;

export function normalizeInterval(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_INTERVAL;
  return Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, Math.round(value)));
}

export class StaggerScheduler {
  private readonly tasks: QueueTask[] = [];
  private intervalMinutes: number;
  private readonly now: () => number;

  constructor(options: SchedulerOptions = {}) {
    this.intervalMinutes = normalizeInterval(options.intervalMinutes ?? DEFAULT_INTERVAL);
    this.now = options.now || (() => Date.now());
  }

  getIntervalMinutes(): number {
    return this.intervalMinutes;
  }

  setIntervalMinutes(raw: unknown): number {
    this.intervalMinutes = normalizeInterval(raw);
    this.recomputeReminders();
    return this.intervalMinutes;
  }

  list(): QueueTask[] {
    return this.tasks.map((item) => ({ ...item }));
  }

  enqueue(input: { id?: string; accountId: string; platform: string; title: string }): QueueTask {
    const accountId = String(input.accountId || '').trim();
    const platform = String(input.platform || '').trim();
    const title = String(input.title || '').trim() || '未命名内容';
    if (!accountId) throw new Error('请选择要发布的账号');
    if (!platform) throw new Error('请选择平台');
    const createdAt = this.now();
    const task: QueueTask = {
      id: input.id || `task-${createdAt}-${this.tasks.length + 1}`,
      accountId,
      platform,
      title,
      status: 'queued',
      createdAt,
      remindAt: createdAt,
      intervalMinutes: this.intervalMinutes,
    };
    this.tasks.push(task);
    this.recomputeReminders();
    return this.tasks.find((item) => item.id === task.id)!;
  }

  dueReminders(at = this.now()): QueueTask[] {
    const due: QueueTask[] = [];
    for (const task of this.tasks) {
      if (task.status === 'queued' && task.remindAt <= at) {
        task.status = 'reminded';
        due.push({ ...task });
      }
    }
    return due;
  }

  markFilling(taskId: string): QueueTask {
    return this.setStatus(taskId, 'filling', ['queued', 'reminded']);
  }

  markAwaitingHuman(taskId: string): QueueTask {
    return this.setStatus(taskId, 'awaiting_human', ['filling', 'reminded', 'queued']);
  }

  markPublished(taskId: string): QueueTask {
    return this.setStatus(taskId, 'published', ['awaiting_human']);
  }

  cancel(taskId: string): QueueTask {
    return this.setStatus(taskId, 'cancelled', ['queued', 'reminded', 'filling', 'awaiting_human']);
  }

  reminderText(task: QueueTask): string {
    return `请处理「${platformName(task.platform)}」账号任务：${task.title}。同平台已按 ${task.intervalMinutes} 分钟错峰排队，请核对后亲自发布。`;
  }

  private setStatus(taskId: string, status: QueueStatus, allowed: QueueStatus[]): QueueTask {
    const task = this.tasks.find((item) => item.id === taskId);
    if (!task) throw new Error('找不到这条排期任务');
    if (!allowed.includes(task.status)) {
      throw new Error('当前任务状态不能这样变更');
    }
    task.status = status;
    return { ...task };
  }

  /** 同一平台的未完成任务按可配置间隔错开提醒时间，避免集中操作。 */
  private recomputeReminders(): void {
    const pending = this.tasks.filter((item) => item.status === 'queued' || item.status === 'reminded');
    const byPlatform = new Map<string, QueueTask[]>();
    for (const task of pending) {
      const list = byPlatform.get(task.platform) || [];
      list.push(task);
      byPlatform.set(task.platform, list);
    }
    const gap = this.intervalMinutes * 60 * 1000;
    for (const list of byPlatform.values()) {
      list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      list.forEach((task, index) => {
        task.intervalMinutes = this.intervalMinutes;
        task.remindAt = task.createdAt + index * gap;
        if (task.status === 'reminded' && task.remindAt > this.now()) task.status = 'queued';
      });
    }
  }
}
