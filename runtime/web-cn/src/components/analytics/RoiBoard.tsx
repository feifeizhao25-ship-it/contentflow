'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { message } from '@/lib/antd-app';
import { platformNameZh } from '@/lib/platform-variants';
import { rankingPlatformNames } from '@/lib/platform-ranking';
import { DataReturnWizard } from '@/components/analytics/DataReturnWizard';

function BarChart({ rows }: { rows: Array<{ name: string; views: number; likes: number; comments: number; shares: number; saves: number; engagementRate: number }> }) {
  const max = Math.max(1, ...rows.map((row) => row.views));
  return (
    <div className="space-y-3" data-testid="roi-chart">
      {rows.map((row) => (
        <div key={row.name}>
          <div className="flex justify-between text-xs text-zinc-600">
            <span>{row.name}</span>
            <span>阅读 {row.views} · 互动率 {row.engagementRate}%</span>
          </div>
          <div className="mt-1 h-3 rounded bg-zinc-100">
            <div className="h-3 rounded bg-emerald-600" style={{ width: `${Math.max(4, (row.views / max) * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-zinc-500">点赞 {row.likes} · 评论 {row.comments} · 收藏 {row.saves} · 分享 {row.shares}</p>
        </div>
      ))}
    </div>
  );
}

export function RoiBoard() {
  const [board, setBoard] = useState<any>(null);
  const [topics, setTopics] = useState<any>(null);
  const [csv, setCsv] = useState('任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝\n');
  const [error, setError] = useState('');
  const [manual, setManual] = useState({ taskId: '', views: '', likes: '', comments: '', saves: '', shares: '', followers: '', completionRate: '' });

  const load = () => {
    Promise.all([
      apiClient.get('/analytics/roi'),
      apiClient.get('/analytics/next-topics'),
    ]).then(([roi, next]) => { setBoard(roi); setTopics(next); }).catch((err) => setError(safeErrorText(err, '回流看板暂时无法加载')));
  };

  useEffect(() => { load(); }, []);

  const chartRows = useMemo(() => (board?.platforms ?? []).map((row: any) => ({
    name: row.platformName || platformNameZh(row.platform),
    views: Number(row.views) || 0,
    likes: Number(row.likes) || 0,
    comments: Number(row.comments) || 0,
    shares: Number(row.shares) || 0,
    saves: Number(row.saves) || 0,
    engagementRate: Number(row.engagementRate) || 0,
  })), [board]);

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
      <h2 className="font-black">跨平台回流与复盘</h2>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      {board && !board.available ? <p className="text-sm text-zinc-600">{board.notice}</p> : null}
      <DataReturnWizard onImported={load} />
      {board?.available ? (
        <>
          <p className="text-sm text-zinc-600">{board.notice}</p>
          <BarChart rows={chartRows} />
          <ul className="text-sm space-y-1">
            {board.platforms.map((row: any) => (
              <li key={row.platform}>{row.platformName || platformNameZh(row.platform)}：阅读或播放 {row.views}，点赞 {row.likes}，评论 {row.comments}，收藏 {row.saves}，分享 {row.shares}，净增粉丝 {row.followers}</li>
            ))}
          </ul>
          <h3 className="font-bold text-sm">单篇多平台排行</h3>
          <ul className="text-sm space-y-1">
            {board.ranking.map((row: any) => <li key={row.contentId}>{row.title} · {row.views} · {rankingPlatformNames(row).join('、')}</li>)}
          </ul>
        </>
      ) : null}
      <h3 className="font-bold text-sm">下一篇选题建议</h3>
      {topics && !topics.available ? <p className="text-sm text-zinc-600">{topics.notice}</p> : null}
      {topics?.available ? (
        <ul className="text-sm space-y-1">
          {topics.topics.map((item: any) => (
            <li key={item.title}>
              {item.title}：{item.reason}
              {item.studioPath ? <> · <a className="underline" href={item.studioPath}>一键带入创作页</a></> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <fieldset className="rounded-xl border border-zinc-200 p-3 space-y-2">
        <legend className="px-1 text-sm font-bold">手动录入真实指标</legend>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <input aria-label="任务编号" className="rounded border px-2 py-1" placeholder="任务编号" value={manual.taskId} onChange={(e) => setManual({ ...manual, taskId: e.target.value })} />
          <input aria-label="阅读或播放" className="rounded border px-2 py-1" placeholder="阅读或播放" value={manual.views} onChange={(e) => setManual({ ...manual, views: e.target.value })} />
          <input aria-label="点赞" className="rounded border px-2 py-1" placeholder="点赞" value={manual.likes} onChange={(e) => setManual({ ...manual, likes: e.target.value })} />
          <input aria-label="评论" className="rounded border px-2 py-1" placeholder="评论" value={manual.comments} onChange={(e) => setManual({ ...manual, comments: e.target.value })} />
          <input aria-label="收藏" className="rounded border px-2 py-1" placeholder="收藏" value={manual.saves} onChange={(e) => setManual({ ...manual, saves: e.target.value })} />
          <input aria-label="分享" className="rounded border px-2 py-1" placeholder="分享" value={manual.shares} onChange={(e) => setManual({ ...manual, shares: e.target.value })} />
          <input aria-label="净增粉丝" className="rounded border px-2 py-1" placeholder="净增粉丝" value={manual.followers} onChange={(e) => setManual({ ...manual, followers: e.target.value })} />
          <input aria-label="完播率" className="rounded border px-2 py-1" placeholder="完播率" value={manual.completionRate} onChange={(e) => setManual({ ...manual, completionRate: e.target.value })} />
        </div>
        <Button onClick={() => void apiClient.post('/analytics/engagement', {
          taskId: manual.taskId,
          views: manual.views === '' ? 0 : Number(manual.views),
          likes: manual.likes === '' ? 0 : Number(manual.likes),
          comments: manual.comments === '' ? 0 : Number(manual.comments),
          saves: manual.saves === '' ? 0 : Number(manual.saves),
          shares: manual.shares === '' ? 0 : Number(manual.shares),
          followers: manual.followers === '' ? 0 : Number(manual.followers),
          completionRate: manual.completionRate,
        }).then(() => { message.success('已保存真实指标，同一任务再次提交会覆盖上次数字'); load(); }).catch((err) => message.error(safeErrorText(err, '录入失败')))}>保存本条指标</Button>
      </fieldset>
      <label className="block text-sm">批量导入表格
        <textarea className="w-full rounded border p-2" rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} />
      </label>
      <Button onClick={() => void apiClient.post('/analytics/engagement/import-csv', { csv }).then((res: any) => { message.success(res.notice || '导入完成'); load(); }).catch((err) => message.error(safeErrorText(err, '导入失败')))}>导入真实指标</Button>
    </section>
  );
}
