import { complianceArchiveLines } from '../content/compliance-archive';
import { lastCompleteChinaWeek } from './own-data-overview';
import { unexpectedAsciiWords } from './user-facing-words';
import { weeklySheets } from './weekly-report';

describe('给用户看的文字', () => {
  it('中文周报和合规档案不出现未允许的英文词，时间按北京时间', () => {
    const sheets = weeklySheets({
      lang: 'zh',
      windowStart: new Date('2026-12-07T16:00:00.000Z'),
      windowEnd: new Date('2026-12-14T16:00:00.000Z'),
      publish: { total: 1, published: 1, failed: 0, inProgress: 0, manualPending: 0, manualDone: 0, cancelled: 0 },
      ai: { generations: 0, byType: [], savedAsContent: 0, approvedOrPublished: 0 },
      contents: [{ title: '笔记', content_type: 'article', status: 'draft', created_at: new Date('2026-12-08T02:00:00.000Z') }],
      tasks: [{ platform: 'douyin', status: 'published', scheduled_at: null, created_at: new Date('2026-12-08T02:00:00.000Z') }],
      engagementNote: '平台接口还没有互动数字。',
      truncated: false,
    });
    const report = sheets.flatMap((sheet) => sheet.rows.flat().map((cell) => String(cell ?? ''))).join('\n');
    expect(report).toContain('抖音');
    expect(report).not.toContain('douyin');
    expect(unexpectedAsciiWords(report)).toEqual([]);
    const archive = complianceArchiveLines({
      title: '草稿',
      body: '今天的笔记',
      aiModel: null,
      createdAt: new Date('2026-12-14T00:00:00.000Z'),
      reviewLines: ['2026-12-14T00:00:00.000Z self_confirm'],
    }, {}).join('\n');
    expect(archive).toContain('自行确认可以发布');
    expect(archive).toContain('北京时间');
    expect(archive).not.toMatch(/self_confirm|\bclear\b|Z/);
    expect(unexpectedAsciiWords(archive)).toEqual([]);
  });

  it('周一导出用上一完整周，而不是刚开始的新一周', () => {
    const monday = new Date('2026-12-13T17:00:00.000Z');
    const week = lastCompleteChinaWeek(monday);
    expect(week.end.toISOString()).toBe('2026-12-13T16:00:00.000Z');
    expect(week.start.toISOString()).toBe('2026-12-06T16:00:00.000Z');
  });
});
