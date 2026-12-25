/** 团队 / MCN 运营看板：只汇总本工作区真实内容、审核记录和已导入平台数据。 */
import { platformLabelZh } from '../../common/platform-label';
import { normalizeTitle } from '../analytics/export-mapping';

export interface TeamOpsMemberInput {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

export interface TeamOpsContentInput {
  id: string;
  title: string | null;
  status: string;
  created_by: string | null;
}

export interface TeamOpsTaskInput {
  content_id: string;
  status: string;
  created_by: string | null;
  platform: string | null;
}

export interface TeamOpsReviewInput {
  content_id: string;
  action: string;
  created_at: Date | string;
}

export interface TeamOpsExportInput {
  title: string;
  platform: string;
  views: number;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
}

export function buildTeamOpsDashboard(input: {
  members: TeamOpsMemberInput[];
  contents: TeamOpsContentInput[];
  tasks: TeamOpsTaskInput[];
  reviews: TeamOpsReviewInput[];
  exports: TeamOpsExportInput[];
}) {
  const titleOwner = new Map<string, string>();
  for (const content of input.contents) {
    const key = normalizeTitle(content.title || '');
    if (key && content.created_by && !titleOwner.has(key)) titleOwner.set(key, content.created_by);
  }

  const members = input.members.map((member) => {
    const mine = input.contents.filter((row) => row.created_by === member.id);
    const published = input.tasks.filter((row) => (row.created_by === member.id || mine.some((item) => item.id === row.content_id)) && ['published', 'manual_done'].includes(row.status));
    const reviewed = mine.filter((row) => ['approved', 'published', 'rejected'].includes(row.status) || input.reviews.some((log) => log.content_id === row.id && ['approve', 'reject', 'self_confirm'].includes(log.action)));
    let firstPass = 0;
    let revised = 0;
    for (const content of mine) {
      const logs = input.reviews.filter((log) => log.content_id === content.id).sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      const rejected = logs.some((log) => log.action === 'reject');
      const passed = logs.some((log) => log.action === 'approve' || log.action === 'self_confirm') || ['approved', 'published'].includes(content.status);
      if (!passed) continue;
      if (rejected) revised += 1;
      else firstPass += 1;
    }
    const attributed = input.exports.filter((row) => titleOwner.get(normalizeTitle(row.title)) === member.id);
    const views = attributed.reduce((sum, row) => sum + row.views, 0);
    const interactions = attributed.reduce((sum, row) => sum + row.likes + row.comments + row.saves + row.shares, 0);
    const decided = firstPass + revised;
    return {
      userId: member.id,
      name: member.name || member.email.split('@')[0] || '未命名成员',
      role: member.role,
      createdContents: mine.length,
      publishedCount: published.length,
      complianceReviewed: reviewed.length,
      firstPassCount: firstPass,
      revisedPassCount: revised,
      compliancePassRate: decided ? Number(((firstPass / decided) * 100).toFixed(1)) : null,
      views,
      interactions,
      attributedPosts: attributed.length,
    };
  });

  const pendingApprovals = input.contents.filter((row) => row.status === 'pending_review').length;
  const turnaround: number[] = [];
  const byContent = new Map<string, TeamOpsReviewInput[]>();
  for (const log of input.reviews) {
    const list = byContent.get(log.content_id) ?? [];
    list.push(log);
    byContent.set(log.content_id, list);
  }
  for (const logs of byContent.values()) {
    const ordered = [...logs].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const submit = ordered.find((log) => log.action === 'submit');
    const done = ordered.find((log) => ['approve', 'reject', 'self_confirm'].includes(log.action) && (!submit || new Date(log.created_at).getTime() >= new Date(submit.created_at).getTime()));
    if (submit && done) turnaround.push(new Date(done.created_at).getTime() - new Date(submit.created_at).getTime());
  }

  const matrixMap = new Map<string, { userId: string; name: string; platform: string; platformName: string; posts: number }>();
  for (const task of input.tasks) {
    const owner = input.contents.find((row) => row.id === task.content_id)?.created_by || task.created_by;
    if (!owner) continue;
    const member = input.members.find((row) => row.id === owner);
    const platform = task.platform || '未标明平台';
    const key = `${owner}|${platform}`;
    const current = matrixMap.get(key) ?? {
      userId: owner,
      name: member?.name || member?.email.split('@')[0] || '未命名成员',
      platform,
      platformName: platformLabelZh(platform),
      posts: 0,
    };
    current.posts += 1;
    matrixMap.set(key, current);
  }

  const hasAny = input.contents.length > 0 || input.exports.length > 0 || input.tasks.length > 0;
  return {
    available: hasAny,
    notice: hasAny
      ? '以下数字全部来自本工作区已保存的内容、审核记录和已导入的平台导出，不会补造团队业绩。'
      : '还没有可汇总的团队产出。请先创作内容，或到数据分析页上传平台导出表格。',
    members,
    approvals: {
      pending: pendingApprovals,
      averageTurnaroundHours: turnaround.length ? Number((turnaround.reduce((sum, ms) => sum + ms, 0) / turnaround.length / 3600000).toFixed(1)) : null,
      turnaroundNotice: turnaround.length ? `依据 ${turnaround.length} 条真实审批记录计算平均耗时。` : '暂无审批记录',
    },
    platformMatrix: [...matrixMap.values()].sort((a, b) => b.posts - a.posts),
    exportNotice: input.exports.length ? `已导入 ${input.exports.length} 条平台作品，按标题匹配到成员作品后计入阅读和互动。` : '还没有导入平台导出数据，成员阅读和互动暂记为 0，不会填写模拟数字。',
  };
}

export function teamOpsCsv(dashboard: ReturnType<typeof buildTeamOpsDashboard>): string {
  const header = '成员,角色,创建内容,已发布或已确认,一次通过,修改后通过,合规通过率,匹配阅读或播放,匹配互动';
  const lines = dashboard.members.map((row) => [
    row.name,
    row.role,
    row.createdContents,
    row.publishedCount,
    row.firstPassCount,
    row.revisedPassCount,
    row.compliancePassRate == null ? '' : `${row.compliancePassRate}%`,
    row.views,
    row.interactions,
  ].map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','));
  return `\uFEFF${header}\n${lines.join('\n')}\n`;
}
