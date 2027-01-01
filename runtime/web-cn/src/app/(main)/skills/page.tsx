'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, CalendarClock, PenLine, Scale, Search, Sparkles, Wand2 } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { formatReviewDate, humanReviewView } from '@/lib/catalog-review';
import { IconTile, PageHeader, StatusPill } from '@/components/ui/cn-kit';

interface ListedSkill {
  id: string;
  title: string;
  summary: string;
  review_status?: string | null;
  human_reviewed_at?: string | null;
}

const ready = [
  { name: '标题与正文', detail: '在创作工作室生成标题、脚本和正文。按实际令牌扣额度。', href: '/studio', Icon: PenLine },
  { name: '平台改写', detail: '同一条内容按抖音、B站、小红书等平台的长度和语气改写。不是自动发布。', href: '/studio', Icon: Wand2 },
  { name: '合规检查', detail: '发布前检查明确违规和可能有风险的表述，并写明这不是法律意见。', href: '/publish', Icon: Scale },
  { name: '爆款拆解', detail: '粘贴你手上的内容再分析。没有接入热点数据源时，不展示编造的榜单。', href: '/hot', Icon: Sparkles },
];

const FILTERS = ['全部', '写作', '平台适配', '合规', '增长', '数据'] as const;

function skillGroup(title: string): (typeof FILTERS)[number] {
  if (/合规|敏感|审核/.test(title)) return '合规';
  if (/排期|日历/.test(title)) return '增长';
  if (/数据|复盘|关键词|搜索/.test(title)) return '数据';
  if (/平台|改写|封面|脚本/.test(title)) return '平台适配';
  return '写作';
}

export default function SkillsPage() {
  const [skills, setSkills] = useState<ListedSkill[] | null>(null);
  const [unread, setUnread] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('全部');
  useEffect(() => {
    let alive = true;
    apiClient.get<{ skills?: ListedSkill[] }>('/growth/skills', { redirectOn401: false })
      .then((res) => { if (alive) setSkills(Array.isArray(res?.skills) ? res.skills : []); })
      .catch(() => { if (alive) setUnread(true); });
    return () => { alive = false; };
  }, []);

  const visible = (skills || []).filter((skill) => filter === '全部' || skillGroup(skill.title) === filter);

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
    <PageHeader icon={<Sparkles className="h-5 w-5" aria-hidden />} title="能力中心" subtitle="已开通能力可直接使用，未接通的不会给假结果。" />
    <div className="flex gap-2 overflow-x-auto pb-1">
      {FILTERS.map((item) => (
        <button key={item} type="button" onClick={() => setFilter(item)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${filter === item ? 'bg-indigo-600 text-white' : 'bg-white text-zinc-700 border border-zinc-200'}`}>{item}</button>
      ))}
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      {ready.map((skill) => (
        <Link href={skill.href} className="cn-card flex items-start gap-3 p-5" key={skill.name}>
          <IconTile><skill.Icon className="h-5 w-5" aria-hidden /></IconTile>
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{skill.name}</h2>
              <StatusPill tone="success">可使用</StatusPill>
            </span>
            <p className="mt-2 line-clamp-2 text-sm leading-6 text-zinc-600">{skill.detail}</p>
          </span>
          <ArrowRight className="mt-2 h-4 w-4 text-zinc-400" aria-hidden />
        </Link>
      ))}
    </div>
    <div className="cn-card p-6">
      <p className="font-semibold">尚未开通</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <StatusPill tone="brand">即将上线：团队审核流</StatusPill>
        <StatusPill>即将上线：品牌语气训练</StatusPill>
      </div>
      <p className="mt-3 text-sm text-zinc-500">这两项还没有执行点。团队邀请在邮件与接受流程接通前也不能添加成员。</p>
    </div>
    <section data-testid="domestic-skills">
      <h2 className="cn-h1">国内版技能</h2>
      <p className="mt-2 max-w-[680px] text-sm leading-6 text-zinc-600">技能已由产品负责人授权启用。付费专属技能会标明层级，使用前仍须人工确认，不会自动发布。</p>
      {unread && <p className="mt-4 text-sm text-zinc-600">暂时读不到技能目录。请稍后重试。</p>}
      {skills && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {visible.map((skill) => {
            const review = humanReviewView({
              human_review_status: skill.review_status === '已启用' || skill.review_status === '已通过人工审核' ? skill.review_status : '待审核',
              human_reviewed_at: skill.human_reviewed_at,
            });
            const Icon = skillGroup(skill.title) === '合规' ? Scale : skillGroup(skill.title) === '数据' ? Search : skillGroup(skill.title) === '增长' ? CalendarClock : PenLine;
            return (
              <article className="cn-card flex items-start gap-3 p-5" key={skill.id}>
                <IconTile><Icon className="h-5 w-5" aria-hidden /></IconTile>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold">{skill.title}</h3>
                    <StatusPill tone={review.label === '待审核' ? 'warn' : 'success'}>{review.label}</StatusPill>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-zinc-600">{skill.summary}</p>
                  {review.date ? <p className="mt-2 text-xs text-zinc-500">复核日期 {formatReviewDate(review.date)}</p> : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  </main>;
}
