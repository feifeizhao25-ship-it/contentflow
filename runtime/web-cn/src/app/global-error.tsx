'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="zh-CN">
      <body className="grid min-h-screen place-items-center bg-[#F6F7FB] p-6 text-zinc-900">
        <main className="w-full max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-8">
          <h1 className="text-xl font-semibold">页面暂时无法显示</h1>
          <p className="mt-3 text-sm leading-6 text-zinc-600">请重新加载。你的内容没有被发布。</p>
          {error.digest ? <p className="mt-3 text-xs text-zinc-500">错误编号：{error.digest}</p> : null}
          <button type="button" onClick={reset} className="mt-6 rounded-xl bg-[#4F46E5] px-5 py-3 font-semibold text-white">重新加载</button>
        </main>
      </body>
    </html>
  );
}
