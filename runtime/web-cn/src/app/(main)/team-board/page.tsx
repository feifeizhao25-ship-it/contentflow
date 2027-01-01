'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Segmented } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

interface TeamBoard {
  available: boolean;
  days: number;
  windowLabel: string;
  notice: string;
  totals: {
    drafts: number;
    published: number;
    views: number;
    likes: number;
    comments: number;
    saves: number;
    highIntentConverted: number;
    complianceBlocked: number;
    pendingReview: number;
  };
  platforms: Array<{ platform: string; platformName: string; posts: number }>;
  members: Array<{ userId: string; name: string; drafts: number; published: number; pendingReview: number; complianceBlocked: number }>;
}

const ZERO = {
  drafts: 0, published: 0, views: 0, likes: 0, comments: 0, saves: 0,
  highIntentConverted: 0, complianceBlocked: 0, pendingReview: 0,
};

export default function TeamBoardPage() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [board, setBoard] = useState<TeamBoard | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const result = await apiClient.get<TeamBoard>(`/team/board?days=${days}`);
      setBoard(result);
      setError('');
    } catch (err) {
      setError(safeErrorText(err, '产出看板暂时无法加载'));
    }
  }, [days]);

  useEffect(() => { void load(); }, [load]);

  const totals = board?.totals ?? ZERO;

  return (
    <main className="mx-auto w-full max-w-6xl min-w-0 space-y-5 px-4 py-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-black text-zinc-900">团队产出看板</h1>
          <p className="mt-1 max-w-[680px] text-sm leading-6 text-zinc-700">没有数据时显示零，不会补演示数字。</p>
          <p className="sr-only">汇总团队成员或个人工作空间在选定时间内的真实草稿、发布、平台分布、互动指标和高意向转化。高意向转化只统计已人工标记回复的高意向互动。没有数据时显示零，不会补演示数字。</p>
        </div>
        <Segmented
          value={days}
          onChange={(value) => setDays(value as 7 | 30 | 90)}
          options={[{ label: '近 7 天', value: 7 }, { label: '近 30 天', value: 30 }, { label: '近 90 天', value: 90 }]}
        />
      </header>
      {error ? <p role="alert" className="text-sm text-red-800">{error}</p> : null}
      {board ? <p className="text-sm text-zinc-700">{board.notice}</p> : null}
      {board && !board.available ? (
        <section className="rounded-2xl border border-dashed border-zinc-300 bg-white p-5" data-testid="team-board-empty">
          <h2 className="text-lg font-black">还没有可汇总的产出</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-700">{board.notice}</p>
          <p className="mt-3 text-sm">
            <a className="font-medium text-indigo-800 underline" href="/studio">去创作</a>
            <span className="mx-2 text-zinc-500">·</span>
            <a className="font-medium text-indigo-800 underline" href="/analytics">去导入平台数据</a>
            <span className="mx-2 text-zinc-500">·</span>
            <a className="font-medium text-indigo-800 underline" href="/inbox">去导入互动</a>
          </p>
        </section>
      ) : null}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['草稿数', totals.drafts],
          ['已发布数', totals.published],
          ['待审核', totals.pendingReview],
          ['评论', totals.comments],
        ].map(([label, value]) => (
          <div key={String(label)} className="cn-card min-w-0 p-4">
            <p className="cn-kpi">{value}</p>
            <p className="text-sm text-zinc-600">{label}</p>
          </div>
        ))}
      </section>
      <details className="cn-inset p-4">
        <summary className="cursor-pointer text-sm font-medium">更多指标</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['阅读或播放', totals.views],
            ['点赞', totals.likes],
            ['收藏', totals.saves],
            ['高意向转化', totals.highIntentConverted],
            ['合规拦截', totals.complianceBlocked],
          ].map(([label, value]) => (
            <div key={String(label)} className="cn-card min-w-0 p-4">
              <p className="cn-kpi">{value}</p>
              <p className="text-sm text-zinc-600">{label}</p>
            </div>
          ))}
        </div>
      </details>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="font-black">各平台分布</h2>
        {(board?.platforms ?? []).length ? (
          <ul className="mt-2 space-y-1 text-sm">{board?.platforms.map((item) => <li key={item.platform}>{item.platformName} · {item.posts} 条发布任务</li>)}</ul>
        ) : (
          <p className="mt-2 text-sm text-zinc-700">这个时间窗口还没有发布任务，平台分布为空。</p>
        )}
      </section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="font-black">成员产出</h2>
        <div className="mt-3 space-y-3 md:hidden">
          {(board?.members ?? []).map((member) => (
            <article key={member.userId} className="rounded-xl border border-zinc-200 p-3">
              <p className="font-bold">{member.name}</p>
              <p className="text-sm">草稿 {member.drafts} · 已发布 {member.published} · 待审核 {member.pendingReview} · 合规拦截 {member.complianceBlocked}</p>
            </article>
          ))}
        </div>
        <div className="mt-3 hidden overflow-x-auto md:block">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-zinc-600">
                <th className="py-2 pr-3">成员</th>
                <th className="py-2 pr-3">草稿</th>
                <th className="py-2 pr-3">已发布</th>
                <th className="py-2 pr-3">待审核</th>
                <th className="py-2 pr-3">合规拦截</th>
              </tr>
            </thead>
            <tbody>
              {(board?.members ?? []).map((member) => (
                <tr key={member.userId} className="border-t border-zinc-100">
                  <td className="py-2 pr-3">{member.name}</td>
                  <td className="py-2 pr-3">{member.drafts}</td>
                  <td className="py-2 pr-3">{member.published}</td>
                  <td className="py-2 pr-3">{member.pendingReview}</td>
                  <td className="py-2 pr-3">{member.complianceBlocked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-sm">
        <a className="font-medium text-indigo-800 underline" href="/team">返回团队协作</a>
      </p>
      <Button onClick={() => void load()}>刷新看板</Button>
    </main>
  );
}
