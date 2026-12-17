import { OverviewLang, PublishSummary } from './own-data-overview';
import { Cell, Sheet } from './xlsx';
import { engagementTakeaway, sourceLabel, type EngagementSample } from './engagement-takeaways';

export interface WeeklyContentRow {
  title: string | null;
  content_type: string;
  status: string;
  created_at: Date;
}

export interface WeeklyTaskRow {
  platform: string | null;
  status: string;
  scheduled_at: Date | null;
  created_at: Date;
}

export interface WeeklyAiSummary {
  generations: number;
  byType: Array<{ label: string; count: number }>;
  savedAsContent: number;
  approvedOrPublished: number;
}

export interface WeeklyReportData {
  lang: OverviewLang;
  windowStart: Date;
  windowEnd: Date;
  publish: PublishSummary;
  ai: WeeklyAiSummary;
  contents: WeeklyContentRow[];
  tasks: WeeklyTaskRow[];
  engagementNote: string;
  userEngagement?: Array<EngagementSample & { recordedAt?: string | null }>;
  truncated: boolean;
}

const COPY = {
  zh: {
    summary: '概览',
    content: '内容',
    publishing: '发布任务',
    engagement: '互动',
    title: '上一完整周工作区报告',
    window: '统计窗口（北京时间）',
    basis: '以下数字只来自本工作区已保存的记录。没有记录时写明「没有记录」，不是估算的播放或涨粉。',
    publishTotal: '发布任务数',
    published: '已发布',
    failed: '失败',
    inProgress: '进行中',
    manualPending: '待人工发布',
    manualDone: '已人工发布',
    cancelled: '已取消',
    generations: 'AI 生成次数',
    saved: '来源为 AI 的稿保存进内容库',
    savedScope: '这一项只数来源标记为 AI 的稿。内容表列出这段时间保存的全部稿件，所以这一项为 0 时，内容表仍可能有记录。',
    approved: '已通过或已发布',
    approvedScope: '这一项同样只数来源标记为 AI、且状态为已通过或已发布的稿。内容表列出这段时间保存的全部稿件，所以这一项为 0 时，内容表仍可能有「已通过」。',
    noPublish: '本周没有保存任何发布任务。',
    contentHeaders: ['标题', '类型', '状态', '创建时间（北京时间）'],
    noContent: '本周没有保存任何内容。这张表是空的，因为工作区里没有这段时间的内容记录。',
    taskHeaders: ['平台', '状态', '计划时间（北京时间）', '创建时间（北京时间）'],
    noTasks: '本周没有保存任何发布任务。这张表是空的，因为工作区里没有这段时间的任务记录。',
    engagementAvailable: '平台接口互动数据',
    engagementNo: '没有',
    engagementUserTable: '平台接口互动数据：没有（下表为用户填写）',
    untitled: '（无标题）',
    unset: '（未填写）',
  },
  en: {
    summary: 'Summary',
    content: 'Content',
    publishing: 'Publishing',
    engagement: 'Engagement',
    title: 'Weekly workspace report',
    window: 'Window (Asia/Shanghai, UTC+8)',
    basis: 'Every number below is a stored record from this workspace. When nothing was stored, the sheet says so. These are not estimated views, likes, or follower changes.',
    publishTotal: 'Publish tasks',
    published: 'Published',
    failed: 'Failed',
    inProgress: 'In progress',
    manualPending: 'Waiting for a person to publish',
    manualDone: 'Published by a person',
    cancelled: 'Cancelled',
    generations: 'AI generations',
    saved: 'AI-sourced drafts saved into the library',
    savedScope: 'This count includes only drafts stored with source AI. The content sheet lists every saved draft in the window, so zero here can still sit above other rows.',
    approved: 'Approved or published',
    approvedScope: 'This count also includes only drafts stored with source AI that are approved or published. The content sheet lists every saved draft, so zero here can still sit above approved rows.',
    noPublish: 'No publish tasks were stored this week.',
    contentHeaders: ['Title', 'Type', 'Status', 'Created at (UTC+8)'],
    noContent: 'No content was saved this week. This sheet is empty because the workspace has no content records in this period.',
    taskHeaders: ['Platform', 'Status', 'Scheduled at (UTC+8)', 'Created at (UTC+8)'],
    noTasks: 'No publish tasks were stored this week. This sheet is empty because the workspace has no task records in this period.',
    engagementAvailable: 'Platform API engagement',
    engagementNo: 'none',
    engagementUserTable: 'Platform API engagement: none (the table below was entered by the user)',
    untitled: '(untitled)',
    unset: '(not set)',
  },
} as const;

/** Beijing time has no daylight saving, so a fixed +8 h offset is exact. */
const SHANGHAI_OFFSET_MS = 8 * 3600 * 1000;

/**
 * "2026-11-21 14:10" in Beijing time. The report used to print raw ISO strings ending in "Z"
 * (UTC) under a header that said Beijing time (2026-11-21 test).
 */
export function shanghaiStamp(value: Date): string {
  return new Date(value.getTime() + SHANGHAI_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
}

const PLATFORM_ZH: Record<string, string> = {
  xhs: '小红书', douyin: '抖音', weixin: '视频号', wechat_mp: '公众号', weibo: '微博', bilibili: 'B站', zhihu: '知乎',
};

const STATUS_ZH: Record<string, string> = {
  draft: '草稿', pending: '待处理', pending_review: '待审核', approved: '已通过', rejected: '已驳回',
  published: '已发布', failed: '失败', cancelled: '已取消', queued: '排队中', processing: '发布中',
  manual_pending: '待你自己发布', manual_done: '你已在平台发出',
};
const TYPE_ZH: Record<string, string> = { article: '文章', video: '视频', image: '图片' };

export function shownStatus(value: string, lang: OverviewLang): string {
  if (lang === 'zh' && STATUS_ZH[value]) return STATUS_ZH[value];
  return value;
}

export function shownType(value: string, lang: OverviewLang): string {
  if (lang === 'zh' && TYPE_ZH[value]) return TYPE_ZH[value];
  return value;
}

export function platformLabel(id: string | null | undefined, lang: OverviewLang): string {
  const raw = String(id ?? '').trim();
  if (!raw) return '';
  if (lang === 'zh' && PLATFORM_ZH[raw]) return PLATFORM_ZH[raw];
  return raw;
}

function stamp(value: Date | null, empty: string): string {
  if (!value) return empty;
  const time = value.getTime();
  return Number.isFinite(time) ? shanghaiStamp(value) : empty;
}

/** The window end is exclusive (next Monday 00:00); show the last minute inside it. */
export function windowText(start: Date, end: Date): string {
  return `${shanghaiStamp(start)} – ${shanghaiStamp(new Date(end.getTime() - 60 * 1000))}`;
}

export function weeklySheets(data: WeeklyReportData): Sheet[] {
  const text = COPY[data.lang];
  const summary: Cell[][] = [
    [text.title],
    [text.window, windowText(data.windowStart, data.windowEnd)],
    [text.basis],
    [],
    [text.publishTotal, data.publish.total],
    [text.published, data.publish.published],
    [text.failed, data.publish.failed],
    [text.inProgress, data.publish.inProgress],
    [text.manualPending, data.publish.manualPending],
    [text.manualDone, data.publish.manualDone],
    [text.cancelled, data.publish.cancelled],
    [text.generations, data.ai.generations],
    [text.saved, data.ai.savedAsContent],
    [text.approved, data.ai.approvedOrPublished],
  ];
  for (const row of data.ai.byType) summary.push([row.label, row.count]);
  if (data.publish.total === 0) summary.push([text.noPublish]);
  if (data.truncated) {
    summary.push([data.lang === 'en' ? 'Row lists are capped at 500 stored records.' : '明细最多列出 500 条已保存记录。']);
  }
  summary.push([]);
  summary.push([text.savedScope]);
  summary.push([text.approvedScope]);

  const content: Cell[][] = [text.contentHeaders.slice()];
  if (!data.contents.length) content.push([text.noContent]);
  else {
    for (const row of data.contents) {
      content.push([
        row.title?.trim() || text.untitled,
        shownType(row.content_type, data.lang),
        shownStatus(row.status, data.lang),
        stamp(row.created_at, text.unset),
      ]);
    }
  }

  const publishing: Cell[][] = [text.taskHeaders.slice()];
  if (!data.tasks.length) publishing.push([text.noTasks]);
  else {
    for (const row of data.tasks) {
      publishing.push([
        platformLabel(row.platform, data.lang) || text.unset,
        shownStatus(row.status, data.lang),
        stamp(row.scheduled_at, text.unset),
        stamp(row.created_at, text.unset),
      ]);
    }
  }

  const filled = data.userEngagement ?? [];
  const engagement: Cell[][] = [[
    filled.length
      ? text.engagementUserTable
      : data.lang === 'zh'
        ? `${text.engagementAvailable}：${text.engagementNo}`
        : `${text.engagementAvailable}: ${text.engagementNo}`,
  ]];
  if (!filled.length) engagement.push([data.engagementNote]);
  if (filled.length && data.lang === 'zh') {
    engagement.push(['来源', '平台', '阅读或播放', '点赞', '评论', '收藏', '转发', '涨粉']);
    for (const row of filled) engagement.push([sourceLabel(row.source), platformLabel(row.platform, data.lang) || text.unset, row.views, row.likes, row.comments, row.saves, row.shares, row.followers]);
    engagement.push([engagementTakeaway(filled, 'zh').message]);
  }

  return [
    { name: text.summary, rows: summary },
    { name: text.content, rows: content },
    { name: text.publishing, rows: publishing },
    { name: text.engagement, rows: engagement },
  ];
}
