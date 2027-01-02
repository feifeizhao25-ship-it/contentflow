/**
 * 60ms 流式输出防卡顿节流缓冲器（Frame-Budget Coalescer）
 * 合并逐 token 推送，避免高频 setState 造成长对话渲染掉帧。
 */
export class StreamThrottle {
  private buffer = '';
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly intervalMs: number;
  private readonly onEmit: (accumulated: string) => void;

  constructor(onEmit: (accumulated: string) => void, intervalMs = 60) {
    this.onEmit = onEmit;
    this.intervalMs = Math.max(16, intervalMs);
  }

  get currentText(): string {
    return this.buffer;
  }

  push(chunk: string): void {
    if (!chunk) return;
    this.buffer += chunk;
    this.dirty = true;
    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.dirty) {
          this.dirty = false;
          this.onEmit(this.buffer);
        }
      }, this.intervalMs);
    }
  }

  flushNow(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.dirty) {
      this.dirty = false;
      this.onEmit(this.buffer);
    }
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.dirty = false;
  }
}
