'use client';

import React, { useEffect, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { message } from '@/lib/antd-app';

export function RoiBoard() {
  const [board, setBoard] = useState<any>(null);
  const [topics, setTopics] = useState<any>(null);
  const [csv, setCsv] = useState('任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝\n');
  const [error, setError] = useState('');

  const load = () => {
    Promise.all([
      apiClient.get('/analytics/roi'),
      apiClient.get('/analytics/next-topics'),
    ]).then(([roi, next]) => { setBoard(roi); setTopics(next); }).catch((err) => setError(safeErrorText(err, '回流看板暂时无法加载')));
  };

  useEffect(() => { load(); }, []);

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
      <h2 className="font-black">跨平台回流与复盘</h2>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      {board && !board.available ? <p className="text-sm text-zinc-600">{board.notice}</p> : null}
      {board?.available ? (
        <>
          <p className="text-sm text-zinc-600">{board.notice}</p>
          <ul className="text-sm space-y-1">
            {board.platforms.map((row: any) => <li key={row.platform}>{row.platform}：阅读或播放 {row.views}，点赞 {row.likes}，净增粉丝 {row.followers}</li>)}
          </ul>
          <h3 className="font-bold text-sm">单篇多平台排行</h3>
          <ul className="text-sm space-y-1">
            {board.ranking.map((row: any) => <li key={row.contentId}>{row.title} · {row.views}</li>)}
          </ul>
        </>
      ) : null}
      {topics && !topics.available ? <p className="text-sm text-zinc-600">{topics.notice}</p> : null}
      {topics?.available ? (
        <ul className="text-sm space-y-1">
          {topics.topics.map((item: any) => <li key={item.title}>{item.title}：{item.reason}</li>)}
        </ul>
      ) : null}
      <label className="block text-sm">批量导入表格
        <textarea className="w-full rounded border p-2" rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} />
      </label>
      <Button onClick={() => void apiClient.post('/analytics/engagement/import-csv', { csv }).then((res: any) => { message.success(res.notice || '导入完成'); load(); }).catch((err) => message.error(safeErrorText(err, '导入失败')))}>导入真实指标</Button>
    </section>
  );
}
