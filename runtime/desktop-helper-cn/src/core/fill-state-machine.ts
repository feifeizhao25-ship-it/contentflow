export type FillStage =
  | 'idle'
  | 'locating'
  | 'filling_title'
  | 'filling_body'
  | 'filling_tags'
  | 'uploading_media'
  | 'awaiting_human'
  | 'registered_published'
  | 'failed';

export interface FillProgress {
  stage: FillStage;
  message: string;
  percent: number;
}

const ORDER: FillStage[] = [
  'idle',
  'locating',
  'filling_title',
  'filling_body',
  'filling_tags',
  'uploading_media',
  'awaiting_human',
  'registered_published',
];

const MESSAGES: Record<FillStage, string> = {
  idle: '等待开始填单',
  locating: '已定位页面',
  filling_title: '已填标题',
  filling_body: '已填正文',
  filling_tags: '已填话题',
  uploading_media: '正在放入本地素材',
  awaiting_human: '待人工确认发布',
  registered_published: '已登记为已发布',
  failed: '填单没有完成',
};

export class FillStateMachine {
  private stage: FillStage = 'idle';
  private history: FillProgress[] = [{ stage: 'idle', message: MESSAGES.idle, percent: 0 }];
  private lastError = '';

  getStage(): FillStage {
    return this.stage;
  }

  getHistory(): FillProgress[] {
    return this.history.map((item) => ({ ...item }));
  }

  getError(): string {
    return this.lastError;
  }

  canPublishRegister(): boolean {
    return this.stage === 'awaiting_human';
  }

  advance(next: FillStage, message?: string): FillProgress {
    if (next === 'failed') {
      return this.fail(message || MESSAGES.failed);
    }
    if (this.stage === 'failed' && next !== 'idle' && next !== 'locating') {
      throw new Error('填单失败后请重新开始');
    }
    if (next === 'registered_published' && this.stage !== 'awaiting_human') {
      throw new Error('请先完成填单并人工确认发布后，再登记已发布');
    }
    if (next === 'awaiting_human' && this.stage === 'registered_published') {
      throw new Error('这条任务已经登记为已发布');
    }
    const from = ORDER.indexOf(this.stage);
    const to = ORDER.indexOf(next);
    if (this.stage !== 'failed' && to < from && next !== 'idle') {
      throw new Error('填单步骤不能回退');
    }
    this.stage = next;
    const progress: FillProgress = {
      stage: next,
      message: message || MESSAGES[next],
      percent: next === 'registered_published' ? 100 : Math.round((Math.max(to, 0) / (ORDER.length - 1)) * 100),
    };
    this.history.push(progress);
    return progress;
  }

  fail(message: string): FillProgress {
    this.stage = 'failed';
    this.lastError = message;
    const progress: FillProgress = { stage: 'failed', message, percent: 0 };
    this.history.push(progress);
    return progress;
  }

  reset(): void {
    this.stage = 'idle';
    this.lastError = '';
    this.history = [{ stage: 'idle', message: MESSAGES.idle, percent: 0 }];
  }

  receipts(): string[] {
    const labels = this.history
      .filter((item) => item.stage !== 'idle' && item.stage !== 'failed')
      .map((item) => item.message);
    if (this.stage === 'awaiting_human' && !labels.includes('待人工确认发布')) {
      labels.push('待人工确认发布');
    }
    return labels;
  }
}
