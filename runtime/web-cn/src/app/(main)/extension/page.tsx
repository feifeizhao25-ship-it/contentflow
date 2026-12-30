'use client';

import React, { useEffect, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

export default function ExtensionGuidePage() {
  const [guide, setGuide] = useState<{ name?: string; steps?: string[]; platforms?: string[]; browsers?: string[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get<any>('/extension/guide').then(setGuide).catch((err) => setError(safeErrorText(err, '暂时无法读取安装说明')));
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-black">多端燕浏览器助手</h1>
      <p className="text-sm"><a className="underline" href="/desktop-helper">多端燕桌面矩阵助手 v1.0</a>：多账号独立会话、本地大视频直传和同平台错峰排期。浏览器助手继续用于单窗口填单。</p>
      <p className="text-sm text-zinc-600">适用于谷歌浏览器、微软 Edge 和 360 极速浏览器。助手只在你已登录的发布页用本地输入事件填入标题、正文、话题，并协助上传封面、配图和视频。最终发布由你亲自点击，不会代发，也不会读取密码或平台登录信息。打开创作者数据页后，可由你主动采集本页可见指标并回传多端燕。</p>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      <Button type="primary" onClick={() => void apiClient.download('/extension/package.zip', '多端燕浏览器助手.zip')}>一键下载扩展压缩包</Button>
      <p className="text-sm">适用浏览器：{(guide?.browsers ?? ['谷歌浏览器', '微软 Edge', '360 极速浏览器']).join('、')}</p>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {(guide?.steps ?? []).map((step) => <li key={step}>{step}</li>)}
      </ol>
      <p className="text-sm">支持平台：{(guide?.platforms ?? []).join('、') || '加载中'}</p>
    </div>
  );
}
