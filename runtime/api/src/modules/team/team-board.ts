/** 团队 / 个人工作空间产出看板。只汇总指定时间窗口内的真实记录，没有数据时返回零值。 */
import { platformLabelZh } from '../../common/platform-label';

export const TEAM_BOARD_WINDOWS = [7, 30, 90] as const;
export type TeamBoardWindow = (typeof TEAM_BOARD_WINDOWS)[number];

export function normalizeTeamBoardDays(raw: unknown): TeamBoardWindow {
  const days = Number(raw);
  if (days === 7 || days === 90) return days;
  return 30;
}

export function windowStart(now: Date, days: TeamBoardWindow): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export interface TeamBoardMemberInput {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

export interface TeamBoardContentInput {
  id: string;
  status: string;
  created_by: string | null;
  created_at: Date | string;
}

export interface TeamBoardTaskInput {
  content_id: string;
  status: string;
  created_by: string | null;
  platform: string | null;
  created_at: Date | string;
}

export interface TeamBoardExportInput {
  platform: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  published_at?: Date | string | null;
  created_at?: Date | string | null;
}

export interface TeamBoardInteractionInput {
  intent: string;
  status: string;
  occurred_at: Date | string;
}

function inWindow(value: Date | string | null | undefined, start: Date, end: Date): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time >= start.getTime() && time <= end.getTime();
}

export function buildTeamBoard(input: {
  days: TeamBoardWindow;
  now?: Date;
  members: TeamBoardMemberInput[];
  contents: TeamBoardContentInput[];
  tasks: TeamBoardTaskInput[];
  exports: TeamBoardExportInput[];
  interactions: TeamBoardInteractionInput[];
}) {
  const now = input.now ?? new Date();
  const start = windowStart(now, input.days);
  const contents = input.contents.filter((row) => inWindow(row.created_at, start, now));
  const tasks = input.tasks.filter((row) => inWindow(row.created_at, start, now));
  const exports = input.exports.filter((row) => inWindow(row.published_at || row.created_at, start, now));
  const interactions = input.interactions.filter((row) => inWindow(row.occurred_at, start, now));

  const drafts = contents.filter((row) => row.status === 'draft').length;
  const published = tasks.filter((row) => ['published', 'manual_done'].includes(row.status)).length;
  const pendingReview = contents.filter((row) => row.status === 'pending_review').length;
  const complianceBlocked = contents.filter((row) => row.status === 'rejected').length;
  const views = exports.reduce((sum, row) => sum + (Number(row.views) || 0), 0);
  const likes = exports.reduce((sum, row) => sum + (Number(row.likes) || 0), 0);
  const comments = exports.reduce((sum, row) => sum + (Number(row.comments) || 0), 0);
  const saves = exports.reduce((sum, row) => sum + (Number(row.saves) || 0), 0);
  const highIntentConverted = interactions.filter((row) => row.intent === 'high_intent' && row.status === 'replied').length;

  const platformMap = new Map<string, { platform: string; platformName: string; posts: number }>();
  for (const task of tasks) {
    const platform = task.platform || '未标明平台';
    const current = platformMap.get(platform) ?? { platform, platformName: platformLabelZh(platform), posts: 0 };
    current.posts += 1;
    platformMap.set(platform, current);
  }

  const members = input.members.map((member) => {
    const mine = contents.filter((row) => row.created_by === member.id);
    const myTasks = tasks.filter((row) => row.created_by === member.id || mine.some((item) => item.id === row.content_id));
    return {
      userId: member.id,
      name: member.name || member.email.split('@')[0] || '未命名成员',
      role: member.role,
      drafts: mine.filter((row) => row.status === 'draft').length,
      published: myTasks.filter((row) => ['published', 'manual_done'].includes(row.status)).length,
      pendingReview: mine.filter((row) => row.status === 'pending_review').length,
      complianceBlocked: mine.filter((row) => row.status === 'rejected').length,
    };
  });

  const hasAny = contents.length > 0 || tasks.length > 0 || exports.length > 0 || interactions.length > 0;
  return {
    available: hasAny,
    days: input.days,
    windowLabel: `近 ${input.days} 天`,
    notice: hasAny
      ? `以下数字全部来自本工作区近 ${input.days} 天已保存的内容、发布任务、导入指标和互动记录，不会补造业绩。`
      : `近 ${input.days} 天还没有可汇总的产出。请先创作内容、登记发布，或导入平台数据和互动记录。`,
    totals: {
      drafts,
      published,
      views,
      likes,
      comments,
      saves,
      highIntentConverted,
      complianceBlocked,
      pendingReview,
    },
    platforms: [...platformMap.values()].sort((a, b) => b.posts - a.posts),
    members,
    empty: {
      drafts: 0,
      published: 0,
      views: 0,
      likes: 0,
      comments: 0,
      saves: 0,
      highIntentConverted: 0,
      complianceBlocked: 0,
      pendingReview: 0,
    },
  };
}
