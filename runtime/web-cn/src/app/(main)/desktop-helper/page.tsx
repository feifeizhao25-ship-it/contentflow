'use client';

import React, { useEffect, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import {
  DESKTOP_HELPER_BRIDGE,
  DESKTOP_HELPER_PROTOCOL,
  openDesktopHelperProtocol,
} from '@/lib/desktop-helper-handoff';

export default function DesktopHelperGuidePage() {
  const [guide, setGuide] = useState<{
    name?: string;
    steps?: string[];
    platforms?: string[];
    notices?: string[];
    protocol?: string;
    localBridge?: string;
  } | null>(null);
  const [error, setError] = useState('');
  const [bridge, setBridge] = useState('尚未检测本机助手');

  useEffect(() => {
    apiClient.get<any>('/desktop-helper/guide').then(setGuide).catch((err) => setError(safeErrorText(err, '暂时无法读取桌面矩阵助手说明')));
  }, []);

  const probeBridge = async () => {
    try {
      const response = await fetch('http://127.0.0.1:17831/health');
      const body = await response.json();
      setBridge(body?.ok ? '已检测到本机多端燕桌面矩阵助手' : '本机助手没有返回可用状态');
    } catch (err) {
      setBridge(safeErrorText(err, '没有检测到本机助手，请先启动多端燕桌面矩阵助手'));
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-black">多端燕桌面矩阵助手 v1.0</h1>
      <p className="text-sm text-zinc-600">
        面向多账号矩阵的本地合规助手。每个账号使用独立本地会话，支持分组、平台标签和一键切换窗口。
        大视频和多图从本机直接放入发布页上传框，不受浏览器扩展内存限制。最终发布由你亲自点击。
        助手不会导出平台登录信息，也不会代点发布。
      </p>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="primary" onClick={() => openDesktopHelperProtocol()}>打开本地协议</Button>
        <Button onClick={() => void probeBridge()}>检测本机助手</Button>
        <a className="inline-flex items-center underline text-sm" href="/extension">查看浏览器助手说明</a>
        <a className="inline-flex items-center underline text-sm" href="/publish">到发布中心下载交接包</a>
      </div>
      <p className="text-sm">本地协议：{guide?.protocol || DESKTOP_HELPER_PROTOCOL}</p>
      <p className="text-sm">本地联调地址：{guide?.localBridge || DESKTOP_HELPER_BRIDGE}</p>
      <p className="text-sm text-zinc-600">{bridge}</p>
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        {(guide?.steps ?? []).map((step) => <li key={step}>{step}</li>)}
      </ol>
      <p className="text-sm">支持平台：{(guide?.platforms ?? []).join('、') || '加载中'}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-600">
        {(guide?.notices ?? []).map((item) => <li key={item}>{item}</li>)}
      </ul>
    </div>
  );
}
