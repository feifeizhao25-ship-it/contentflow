'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

function WechatCallback() {
  const params = useSearchParams();
  const started = useRef(false);
  const [text, setText] = useState('正在完成公众号授权…');

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const authCode = params.get('auth_code') || '';
    const state = params.get('state') || '';
    if (!authCode || !state) {
      setText('没有收到微信授权结果。请回到账号连接页，重新点击「授权绑定微信公众号」。');
      return;
    }
    apiClient.post<{ account?: { nickname?: string } }>('/wechat-open/bind', { authCode, state }).then((result) => {
      const name = result?.account?.nickname || '公众号';
      setText(`已绑定「${name}」。可以回到账号连接页查看，或到创作工作室选择这个公众号保存草稿、确认发布。`);
    }).catch((error) => {
      setText(safeErrorText(error, '公众号授权没有完成，请重新扫码绑定'));
    });
  }, [params]);

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-bold text-zinc-900">微信公众号授权</h1>
      <p className="mt-4 text-sm leading-7 text-zinc-700" role="status">{text}</p>
      <p className="mt-6">
        <Link href="/accounts" className="text-sm font-medium text-indigo-700">返回账号连接</Link>
      </p>
    </main>
  );
}

export default function WechatCallbackPage() {
  return (
    <React.Suspense fallback={<main className="px-4 py-12 text-sm text-zinc-600">正在完成公众号授权…</main>}>
      <WechatCallback />
    </React.Suspense>
  );
}
