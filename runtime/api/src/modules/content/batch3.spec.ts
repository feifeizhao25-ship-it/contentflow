import { complianceArchiveLines } from './compliance-archive';
import { findMinuteConflict, rescheduleBlocked } from '../publish/reschedule';

describe('batch 3 rules', () => {
  it('archive says the provider code is unconfigured and does not invent a number', () => {
    const lines = complianceArchiveLines({
      title: '草稿',
      body: '【本内容由 AI 生成】\n今天的笔记',
      aiModel: '本地模型',
      createdAt: new Date('2026-12-14T00:00:00Z'),
      reviewLines: [],
    }, {});
    expect(lines.join('\n')).toContain('待配置（待主人定）');
    expect(lines.join('\n')).not.toMatch(/\d{18}/);
    expect(lines.join('\n')).toContain('显式标识位置');
  });

  it('published tasks cannot move and the same account minute conflicts', () => {
    expect(rescheduleBlocked('published')).toBe(true);
    expect(rescheduleBlocked('manual_pending')).toBe(false);
    const at = new Date('2026-12-14T09:00:30+08:00');
    expect(findMinuteConflict([
      { id: 'other', accountId: 'acc', at: new Date('2026-12-14T09:00:10+08:00') },
    ], 'self', 'acc', at)).toBe(true);
    expect(findMinuteConflict([
      { id: 'other', accountId: 'acc', at: new Date('2026-12-14T09:00:10+08:00') },
    ], 'self', 'other-account', at)).toBe(false);
  });
});
