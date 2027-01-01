'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button, Card, Checkbox, Input, Select, Tag } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { IconTile, InfoDisclosure, PageHeader, PlatformGlyph, StatusPill } from '@/components/ui/cn-kit';
import { StructuredResult } from '@/components/common/StructuredResult';
import { Radar, Sparkles } from 'lucide-react';

const { TextArea } = Input;

interface Capability {
  modelConfigured?: boolean;
  engineLabel?: string;
  notice?: string;
  dailyCapCny?: number;
}

interface SourceContent {
  id: string;
  title: string;
  body: string;
}

interface SourcePublish {
  id: string;
  title: string;
  body: string;
  platform?: string | null;
  metrics?: Record<string, number>;
}

interface Dimension {
  key: string;
  label: string;
  score: number;
  comment: string;
}

interface PlatformFit {
  platform: string;
  label: string;
  score: number;
  comment: string;
}

interface ComplianceHit {
  rule: string;
  reason: string;
  source: string;
  sourceUrl: string;
  suggestion: string;
  review_status: string;
  matchedTerms?: string[];
}

interface Report {
  overallScore: number;
  hookScore: number;
  titleScore: number;
  structureScore: number;
  dimensions: Dimension[];
  platformFit: PlatformFit[];
  compliance: {
    risk_level: string;
    review_status: string;
    hits: ComplianceHit[];
    suggestion: string;
    disclaimer: string;
    basis?: Array<{ title: string; url: string; excerpt: string; review_status: string }>;
  };
  actions: string[];
  engineLabel: string;
  radar: Array<{ axis: string; score: number }>;
}

interface Diagnosis {
  id: string;
  title: string;
  sourceKind: string;
  engineLabel: string;
  report: Report;
  createdAt: string;
  replicas?: Array<{ contentId: string; platform: string; title: string }>;
}

interface ReplicaDraft {
  contentId: string;
  platform: string;
  platformLabel: string;
  title: string;
  editPath: string;
}

const PLATFORMS = [
  { id: 'xhs', label: '小红书图文' },
  { id: 'douyin', label: '抖音口播' },
  { id: 'wechat_mp', label: '公众号长文' },
  { id: 'bilibili', label: 'B站脚本' },
  { id: 'kuaishou', label: '快手短文案' },
  { id: 'weixin', label: '视频号' },
  { id: 'zhihu', label: '知乎回答' },
];

const DARK_BUTTON: React.CSSProperties = {
  color: '#ffffff',
  backgroundColor: '#18181b',
  borderColor: '#18181b',
};

function RadarChart({ points }: { points: Array<{ axis: string; score: number }> }) {
  const size = 240;
  const cx = 120;
  const cy = 120;
  const radius = 78;
  const count = Math.max(points.length, 1);
  const coord = (index: number, score: number) => {
    const angle = (-Math.PI / 2) + (index * 2 * Math.PI) / count;
    const r = radius * (Math.max(0, Math.min(100, score)) / 100);
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
  };
  const polygon = points.map((item, index) => coord(index, item.score).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-56 w-56" role="img" aria-label="爆款诊断雷达图">
      {[0.25, 0.5, 0.75, 1].map((scale) => (
        <polygon
          key={scale}
          fill="none"
          stroke="#d4d4d8"
          points={points.map((_, index) => coord(index, scale * 100).join(',')).join(' ')}
        />
      ))}
      <polygon points={polygon} fill="rgba(24,24,27,0.18)" stroke="#18181b" strokeWidth="2" />
      {points.map((item, index) => {
        const [x, y] = coord(index, 118);
        return (
          <text key={item.axis} x={x} y={y} textAnchor="middle" fontSize="11" fill="#18181b">
            {item.axis}
          </text>
        );
      })}
    </svg>
  );
}

export function ViralLabPanel() {
  const [capability, setCapability] = useState<Capability | null>(null);
  const [contents, setContents] = useState<SourceContent[]>([]);
  const [published, setPublished] = useState<SourcePublish[]>([]);
  const [reports, setReports] = useState<Diagnosis[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sourceMode, setSourceMode] = useState<'paste' | 'content' | 'publish'>('paste');
  const [contentId, setContentId] = useState('');
  const [publishTaskId, setPublishTaskId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [active, setActive] = useState<Diagnosis | null>(null);
  const [platforms, setPlatforms] = useState<string[]>(['xhs', 'douyin']);
  const [drafts, setDrafts] = useState<ReplicaDraft[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [caps, sources, history] = await Promise.all([
        apiClient.get<Capability>('/viral-lab/capabilities'),
        apiClient.get<{ contents: SourceContent[]; published: SourcePublish[] }>('/viral-lab/sources'),
        apiClient.get<{ reports: Diagnosis[] }>('/viral-lab/reports'),
      ]);
      setCapability(caps);
      setContents(Array.isArray(sources?.contents) ? sources.contents : []);
      setPublished(Array.isArray(sources?.published) ? sources.published : []);
      setReports(Array.isArray(history?.reports) ? history.reports : []);
    } catch (error) {
      message.error(safeErrorText(error, '暂时无法读取爆款实验室'));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedPublish = useMemo(
    () => published.find((item) => item.id === publishTaskId) || null,
    [published, publishTaskId],
  );

  const diagnose = async () => {
    setBusy(true);
    setDrafts([]);
    try {
      const payload = sourceMode === 'content'
        ? { contentId }
        : sourceMode === 'publish'
          ? { publishTaskId }
          : { title, body };
      const result = await apiClient.post<Diagnosis>('/viral-lab/diagnose', payload);
      setActive(result);
      setReports((prev) => [result, ...prev.filter((item) => item.id !== result.id)]);
      message.success('诊断完成，报告已保存');
    } catch (error) {
      message.error(safeErrorText(error, '诊断没有完成'));
    } finally {
      setBusy(false);
    }
  };

  const openReport = async (item: Diagnosis) => {
    try {
      const detail = await apiClient.get<Diagnosis>(`/viral-lab/reports/${item.id}`);
      setActive(detail);
      const labels = Object.fromEntries(PLATFORMS.map((platform) => [platform.id, platform.label]));
      setDrafts((detail.replicas || []).map((replica) => ({
        contentId: replica.contentId,
        platform: replica.platform,
        platformLabel: labels[replica.platform] || replica.platform,
        title: replica.title,
        editPath: `/studio?contentId=${encodeURIComponent(replica.contentId)}`,
      })));
    } catch (error) {
      setActive(item);
      setDrafts([]);
      message.error(safeErrorText(error, '暂时无法读取这条诊断记录'));
    }
  };

  const replica = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const result = await apiClient.post<{ drafts: ReplicaDraft[]; notice?: string }>(
        `/viral-lab/reports/${active.id}/replica`,
        { platforms },
      );
      setDrafts(Array.isArray(result?.drafts) ? result.drafts : []);
      message.success(result?.notice || '复刻草稿已写入内容库');
    } catch (error) {
      message.error(safeErrorText(error, '复刻没有完成'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<Radar className="h-5 w-5" aria-hidden />}
        title="爆款诊断与一键复刻"
        subtitle="先看评分，再决定要不要复刻。"
      />
      <p className="sr-only">多端燕</p>
      <InfoDisclosure summary="诊断会给出哪些分数 · 查看说明">
        <p>选择内容库作品、已发布记录，或粘贴标题和口播脚本。系统给出综合潜力、黄金前 3 秒、标题、结构和平台适配评分，并按目标平台生成防搬运草稿，写入内容库后由你确认发布。</p>
        {capability?.notice ? <p className="mt-2">{capability.notice}</p> : null}
      </InfoDisclosure>

      <Card className="rounded-[24px] border-none">
        <div className="flex flex-wrap gap-2">
          {[
            ['paste', '粘贴文本'],
            ['content', '内容库作品'],
            ['publish', '已发布记录'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="rounded-xl px-3 py-2 text-sm font-semibold"
              style={sourceMode === id ? DARK_BUTTON : { color: '#18181b', backgroundColor: '#f4f4f5' }}
              onClick={() => setSourceMode(id as typeof sourceMode)}
            >
              {label}
            </button>
          ))}
        </div>

        {sourceMode === 'content' ? (
          <Select
            className="mt-4 w-full"
            placeholder="选择内容库作品"
            aria-label="选择内容库作品"
            value={contentId || undefined}
            onChange={setContentId}
            options={contents.map((item) => ({ value: item.id, label: item.title || '未命名内容' }))}
          />
        ) : null}

        {sourceMode === 'publish' ? (
          <div className="mt-4 space-y-2">
            <Select
              className="w-full"
              placeholder="选择已发布记录"
              aria-label="选择已发布记录"
              value={publishTaskId || undefined}
              onChange={setPublishTaskId}
              options={published.map((item) => ({ value: item.id, label: item.title || '未命名已发布内容' }))}
            />
            {selectedPublish?.metrics ? (
              <p className="text-sm text-zinc-700">
                曝光 {selectedPublish.metrics.views ?? 0} · 点赞 {selectedPublish.metrics.likes ?? 0} · 评论 {selectedPublish.metrics.comments ?? 0} · 收藏 {selectedPublish.metrics.saves ?? 0}
                {selectedPublish.metrics.completionRate != null ? ` · 完播率 ${selectedPublish.metrics.completionRate}` : ''}
              </p>
            ) : null}
          </div>
        ) : null}

        {sourceMode === 'paste' ? (
          <div className="mt-4 space-y-3">
            <Input aria-label="标题" placeholder="标题" value={title} onChange={(event) => setTitle(event.target.value)} />
            <TextArea aria-label="正文或口播脚本" placeholder="粘贴正文或口播脚本" rows={7} value={body} onChange={(event) => setBody(event.target.value)} />
          </div>
        ) : null}

        <Button
          className="mt-4"
          style={DARK_BUTTON}
          loading={busy}
          onClick={() => void diagnose()}
        >
          开始诊断
        </Button>
      </Card>

      {!loaded ? <Card className="rounded-[24px] border-none"><p className="text-sm text-zinc-700">正在读取诊断记录。</p></Card> : null}

      {loaded && reports.length === 0 && !active ? (
        <Card className="rounded-[24px] border-none">
          <h2 className="text-lg font-bold text-zinc-950">还没有诊断记录</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-700">完成第一次诊断后，这里会显示历史报告和复刻草稿。没有历史记录时不会展示示例数据。</p>
        </Card>
      ) : null}

      {active ? (
        <Card className="rounded-[24px] border-none">
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <IconTile><Sparkles className="h-5 w-5" aria-hidden /></IconTile>
                <div>
                  <h2 className="text-xl font-bold text-zinc-950">{active.title}</h2>
                  <p className="mt-1 text-sm text-zinc-700">分析来源：{active.report.engineLabel || active.engineLabel}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="cn-kpi">{active.report.overallScore}</p>
                <StatusPill tone="brand">综合爆款潜力</StatusPill>
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
            <RadarChart points={active.report.radar || []} />
            <div className="space-y-2">
              {(active.report.dimensions || []).map((item) => (
                <details key={item.key} className="cn-inset p-3">
                  <summary className="flex cursor-pointer list-none items-center gap-3">
                    <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-950">{item.label}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-200"><span className="block h-full bg-indigo-500" style={{ width: `${item.score}%` }} /></span>
                    <span className="tabular-nums text-sm font-bold">{item.score}</span>
                  </summary>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-zinc-700">{item.comment}</p>
                </details>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {(active.report.platformFit || []).map((item) => (
              <details key={item.platform} className="cn-inset p-3">
                <summary className="flex cursor-pointer list-none items-center gap-2">
                  <PlatformGlyph platform={item.platform} />
                  <span className="text-sm font-semibold text-zinc-950">{item.label}</span>
                  <span className="ml-auto tabular-nums font-bold">{item.score}</span>
                </summary>
                <p className="mt-2 text-sm text-zinc-700">{item.comment}</p>
              </details>
            ))}
          </div>

          <div className="mt-5">
            <h3 className="text-base font-bold text-zinc-950">合规风险提示</h3>
            <p className="mt-1 text-sm text-zinc-700">风险等级：{active.report.compliance.risk_level} · 资料状态：{active.report.compliance.review_status}</p>
            {(active.report.compliance.hits || []).length === 0 ? (
              <p className="mt-2 text-sm text-zinc-700">这次没有命中已登记规则。未发现风险不等于可以发布。</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {active.report.compliance.hits.map((hit) => (
                  <li key={`${hit.rule}-${hit.reason}`} className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-800">
                    <p className="font-semibold">{hit.reason}</p>
                    <p className="mt-1">出处：{hit.source}{hit.sourceUrl ? `（${hit.sourceUrl}）` : ''} · {hit.review_status}</p>
                    <p className="mt-1">修改建议：{hit.suggestion}</p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-sm text-zinc-700">{active.report.compliance.suggestion}</p>
            <InfoDisclosure summary="诊断仅供参考，发布前需人工确认 · 说明">
              <p>{active.report.compliance.disclaimer}</p>
            </InfoDisclosure>
          </div>

          <div className="mt-5">
            <h3 className="text-base font-bold text-zinc-950">可执行优化动作</h3>
            <StructuredResult
              text={(active.report.actions || []).map((item) => `- ${item}`).join('\n') || '暂无优化动作'}
              title="优化建议"
              tags={['待人工确认']}
            />
          </div>

          <div className="mt-5">
            <h3 className="text-base font-bold text-zinc-950">选择目标平台后一键复刻</h3>
            <Checkbox.Group
              className="mt-3 grid gap-2 sm:grid-cols-2"
              value={platforms}
              onChange={(value) => setPlatforms(value as string[])}
              options={PLATFORMS.map((item) => ({ label: item.label, value: item.id }))}
            />
            <Button className="mt-4" style={DARK_BUTTON} loading={busy} onClick={() => void replica()}>
              一键复刻并写入草稿箱
            </Button>
          </div>
        </Card>
      ) : null}

      {drafts.length > 0 ? (
        <Card className="rounded-[24px] border-none">
          <h2 className="text-lg font-bold text-zinc-950">复刻草稿已入库</h2>
          <ul className="mt-3 space-y-2">
            {drafts.map((item) => (
              <li key={item.contentId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 p-3">
                <span className="text-sm text-zinc-900">{item.platformLabel} · {item.title}</span>
                <span className="flex gap-2">
                  <Link href={item.editPath} className="rounded-lg px-3 py-1 text-sm font-semibold" style={DARK_BUTTON}>去编辑</Link>
                  <Link href="/contents" className="rounded-lg px-3 py-1 text-sm font-semibold" style={{ color: '#18181b', backgroundColor: '#e4e4e7' }}>看草稿箱</Link>
                  <Link href="/publish" className="rounded-lg px-3 py-1 text-sm font-semibold" style={{ color: '#18181b', backgroundColor: '#e4e4e7' }}>去分发</Link>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {reports.length > 0 ? (
        <Card className="rounded-[24px] border-none">
          <h2 className="text-lg font-bold text-zinc-950">历史诊断</h2>
          <ul className="mt-3 space-y-2">
            {reports.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="w-full rounded-xl px-3 py-2 text-left text-sm font-semibold"
                  style={{ color: '#18181b', backgroundColor: '#f4f4f5' }}
                  onClick={() => { void openReport(item); }}
                >
                  {item.title} · 综合 {item.report?.overallScore ?? '-'}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
