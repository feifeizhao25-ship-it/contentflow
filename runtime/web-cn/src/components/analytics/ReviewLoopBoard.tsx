'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

export function ReviewLoopBoard({ refreshKey = 0 }: { refreshKey?: number }) {
  const [review, setReview] = useState<any>(null);
  const [error, setError] = useState('');
  const [deepNotice, setDeepNotice] = useState('');

  useEffect(() => {
    apiClient.get('/analytics/review-loop')
      .then(setReview)
      .catch((err) => setError(safeErrorText(err, '复盘结果暂时无法加载')));
  }, [refreshKey]);

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3 min-w-0" data-testid="review-loop-board">
      <h2 className="font-black">数据复盘与下一篇选题</h2>
      {error ? <p className="text-sm text-amber-800">{error}</p> : null}
      {review && !review.available ? (
        <p className="text-sm text-zinc-600">{review.notice || '还没有导入平台导出数据。请先上传各平台后台导出的表格。'}</p>
      ) : null}
      {review?.available ? (
        <>
          <p className="text-sm text-zinc-600">{review.notice}</p>
          <h3 className="font-bold text-sm">表现较好的作品</h3>
          <ul className="text-sm space-y-1">
            {(review.topTopics ?? []).map((item: any) => (
              <li key={`${item.platform}-${item.title}`} className="break-words">
                {item.title} · {item.platformName} · 阅读或播放 {item.views} · 互动 {item.interactions}
              </li>
            ))}
          </ul>
          <h3 className="font-bold text-sm">相对偏弱的作品</h3>
          {(review.weakPatterns ?? []).length ? (
            <ul className="text-sm space-y-1">
              {review.weakPatterns.map((item: any) => (
                <li key={item.title} className="break-words">{item.title}：{item.reason}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-600">当前样本还不足以判断偏弱模式。</p>
          )}
          <h3 className="font-bold text-sm">发布时段</h3>
          <p className="text-sm text-zinc-600">{review.bestHours?.notice}</p>
          {review.bestHours?.available ? (
            <ul className="text-sm space-y-1">
              {review.bestHours.hours.map((item: any) => (
                <li key={item.hour}>{item.hour} 时 · 阅读或播放 {item.views} · {item.posts} 篇</li>
              ))}
            </ul>
          ) : null}
          <h3 className="font-bold text-sm">下一篇推荐选题</h3>
          <div className="space-y-3">
            {(review.topics ?? []).map((item: any) => (
              <article key={item.title} className="rounded-xl border border-zinc-200 p-3 min-w-0">
                <p className="font-bold break-words">{item.title}</p>
                <p className="mt-1 text-sm text-zinc-600 break-words">{item.reason}</p>
                <Link
                  href={item.studioPath || `/studio?topic=${encodeURIComponent(item.title)}`}
                  className="mt-2 inline-flex text-sm font-bold underline"
                >
                  一键带入创作页
                </Link>
              </article>
            ))}
          </div>
          <Button
            onClick={() => void apiClient.post<any>('/analytics/next-topics/deep', {}).then((res) => {
              setDeepNotice(res.notice || '已整理深度策略');
              if (Array.isArray(res.topics) && res.topics.length) {
                setReview((current: any) => ({ ...current, topics: res.topics.map((item: any) => ({ ...item, studioPath: item.studioPath || `/studio?topic=${encodeURIComponent(item.title)}` })) }));
              }
            }).catch((err) => setError(safeErrorText(err, '深度策略暂时无法整理')))}
          >
            需要时再整理深度策略
          </Button>
          {deepNotice ? <p className="text-sm text-zinc-600">{deepNotice}</p> : null}
        </>
      ) : null}
    </section>
  );
}
