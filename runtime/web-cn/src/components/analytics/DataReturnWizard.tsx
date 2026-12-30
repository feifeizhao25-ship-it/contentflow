'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

interface ReturnPath {
  id: string;
  title: string;
  status: string;
  detail: string;
  action: string;
}

export function DataReturnWizard({ onImported }: { onImported?: () => void }) {
  const [paths, setPaths] = useState<ReturnPath[]>([]);
  const [emptyNotice, setEmptyNotice] = useState('还没有回填的平台数据。下面三条路径都只导入真实指标，不会编造看板数字。');
  const [csv, setCsv] = useState('任务编号,作品链接,阅读或播放,点赞,评论,收藏,分享,完播率,净增粉丝\n');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get<{ paths?: ReturnPath[]; emptyNotice?: string }>('/analytics/return-guide')
      .then((guide) => {
        setPaths(Array.isArray(guide.paths) ? guide.paths : []);
        if (guide.emptyNotice) setEmptyNotice(guide.emptyNotice);
      })
      .catch((err) => setError(safeErrorText(err, '数据回流向导暂时无法加载')));
  }, []);

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3" data-testid="data-return-wizard">
      <h2 className="font-black">数据回流向导</h2>
      <p className="text-sm text-zinc-600">{emptyNotice}</p>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      <ol className="space-y-3">
        {paths.map((path, index) => (
          <li key={path.id} className="rounded-xl border border-zinc-200 p-3 text-sm">
            <p className="font-bold">{index + 1}. {path.title}（{path.status}）</p>
            <p className="mt-1 text-zinc-600">{path.detail}</p>
            <p className="mt-1">{path.action}</p>
            {path.id === 'csv' ? (
              <div className="mt-2 space-y-2">
                <Button onClick={() => void apiClient.download('/analytics/engagement/csv-template', '数据回流模板.csv').catch((err) => setError(safeErrorText(err, '模板下载失败')))}>下载标准表格模板</Button>
                <label className="block">
                  粘贴已填写的真实指标
                  <textarea className="w-full mt-1 rounded border p-2" rows={4} value={csv} onChange={(event) => setCsv(event.target.value)} />
                </label>
                <Button type="primary" onClick={() => void apiClient.post<{ notice?: string }>('/analytics/engagement/import-csv', { csv }).then((res) => {
                  setNotice(res.notice || '导入完成');
                  onImported?.();
                }).catch((err) => setError(safeErrorText(err, '导入失败')))}>导入真实指标</Button>
              </div>
            ) : null}
            {path.id === 'extension' ? (
              <>
                <p className="mt-2">打开平台创作者数据页后，可在助手里点「一键采集本页数据回传多端燕」。请先保持本页登录，并填写已发布任务编号。</p>
                <p className="mt-2"><Link className="underline" href="/extension">打开浏览器助手安装说明</Link></p>
                <p className="mt-2"><Link className="underline" href="/desktop-helper">打开桌面矩阵助手说明</Link>，在独立账号窗口采集本页可见指标。</p>
              </>
            ) : null}
            {path.id === 'wechat' ? (
              <p className="mt-2"><Link className="underline" href="/publish">查看公众号配置与回填入口</Link></p>
            ) : null}
          </li>
        ))}
      </ol>
      {notice ? <p className="text-sm text-emerald-800">{notice}</p> : null}
    </section>
  );
}
