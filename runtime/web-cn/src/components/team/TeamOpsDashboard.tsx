'use client';

import React, { useEffect, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

const ROLE_ZH: Record<string, string> = {
  owner: '所有者',
  admin: '管理员',
  editor: '编辑',
  viewer: '查看者',
};

export function TeamOpsDashboard() {
  const [board, setBoard] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get('/team/ops-dashboard')
      .then(setBoard)
      .catch((err) => setError(safeErrorText(err, '运营看板暂时无法加载')));
  }, []);

  return (
    <section className="space-y-4 min-w-0" data-testid="team-ops-dashboard">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-black">团队 / MCN 运营看板</h2>
          <p className="text-sm text-zinc-600">只汇总本工作区已保存的内容、审核记录和已导入的平台数据。</p>
        </div>
        <Button
          onClick={() => void apiClient.download('/team/ops-dashboard.csv', '团队运营看板.csv').catch((err) => setError(safeErrorText(err, '导出失败')))}
        >
          导出团队报表
        </Button>
      </div>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      {board && !board.available ? (
        <p className="rounded-xl border border-dashed border-zinc-300 bg-white p-4 text-sm text-zinc-600" data-testid="team-ops-empty">
          {board.notice || '还没有可汇总的团队产出。请先创作内容，或到数据分析页上传平台导出表格。'}
        </p>
      ) : null}
      {board?.available ? (
        <>
          <p className="text-sm text-zinc-600">{board.notice}</p>
          <p className="text-sm text-zinc-600">{board.exportNotice}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 bg-white p-4 min-w-0">
              <p className="text-sm text-zinc-500">待审批</p>
              <p className="text-2xl font-black">{board.approvals?.pending ?? 0}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 min-w-0">
              <p className="text-sm text-zinc-500">平均审批耗时</p>
              <p className="text-lg font-black break-words">
                {board.approvals?.averageTurnaroundHours == null ? '暂无审批记录' : `${board.approvals.averageTurnaroundHours} 小时`}
              </p>
              {board.approvals?.averageTurnaroundHours != null ? <p className="text-xs text-zinc-500">{board.approvals?.turnaroundNotice}</p> : null}
            </div>
          </div>
          <div className="space-y-3 md:hidden">
            {(board.members ?? []).map((member: any) => (
              <article key={member.userId} className="rounded-xl border border-zinc-200 bg-white p-3 min-w-0">
                <p className="font-bold break-words">{member.name}</p>
                <p className="text-sm text-zinc-600">{ROLE_ZH[member.role] || '成员'}</p>
                <p className="mt-2 text-sm">创建内容 {member.createdContents} · 已发布或已确认 {member.publishedCount}</p>
                <p className="text-sm">一次通过 {member.firstPassCount} · 修改后通过 {member.revisedPassCount}</p>
                <p className="text-sm">合规通过率 {member.compliancePassRate == null ? '暂无审核结果' : `${member.compliancePassRate}%`}</p>
                <p className="text-sm">匹配阅读或播放 {member.views} · 匹配互动 {member.interactions}</p>
              </article>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-2 pr-3">成员</th>
                  <th className="py-2 pr-3">创建内容</th>
                  <th className="py-2 pr-3">已发布或已确认</th>
                  <th className="py-2 pr-3">一次通过</th>
                  <th className="py-2 pr-3">修改后通过</th>
                  <th className="py-2 pr-3">合规通过率</th>
                  <th className="py-2 pr-3">匹配阅读或播放</th>
                  <th className="py-2 pr-3">匹配互动</th>
                </tr>
              </thead>
              <tbody>
                {(board.members ?? []).map((member: any) => (
                  <tr key={member.userId} className="border-t border-zinc-100">
                    <td className="py-2 pr-3 break-words">{member.name}</td>
                    <td className="py-2 pr-3">{member.createdContents}</td>
                    <td className="py-2 pr-3">{member.publishedCount}</td>
                    <td className="py-2 pr-3">{member.firstPassCount}</td>
                    <td className="py-2 pr-3">{member.revisedPassCount}</td>
                    <td className="py-2 pr-3">{member.compliancePassRate == null ? '暂无审核结果' : `${member.compliancePassRate}%`}</td>
                    <td className="py-2 pr-3">{member.views}</td>
                    <td className="py-2 pr-3">{member.interactions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="font-bold text-sm">成员平台分布</h3>
          {(board.platformMatrix ?? []).length ? (
            <ul className="text-sm space-y-1">
              {board.platformMatrix.map((item: any) => (
                <li key={`${item.userId}-${item.platform}`} className="break-words">{item.name} · {item.platformName} · {item.posts} 条发布任务</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-600">还没有发布任务，暂无平台分布。</p>
          )}
        </>
      ) : null}
    </section>
  );
}
