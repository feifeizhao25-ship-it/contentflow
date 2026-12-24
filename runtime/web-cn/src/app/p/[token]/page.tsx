'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { copyTextOrThrow } from '@/lib/copy-text';

interface Pack {
  platformName: string;
  title: string;
  body: string;
  hashtags: string[];
  coverUrl: string | null;
  aiLabel: string | null;
  videos?: Array<{ id: string; durationSeconds: number; posterUrl: string | null; videoUrl: string | null; aiGeneratedLabel: string }>;
}

export default function HandoffPage() {
  const params = useParams<{ token: string }>();
  const [pack, setPack] = useState<Pack | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = params?.token;
    if (!token) return;
    apiClient.get<{ pack: Pack }>(`/publish/handoff/${token}`).then((res) => setPack(res.pack)).catch((err) => {
      setError(safeErrorText(err, '链接已失效，请回到电脑上重新打开发布材料'));
    });
  }, [params]);

  const copy = async (text: string) => {
    await copyTextOrThrow(text);
  };

  if (error) return <main className="mx-auto max-w-lg p-6 text-sm">{error}</main>;
  if (!pack) return <main className="mx-auto max-w-lg p-6 text-sm">正在打开发布材料</main>;
  return (
    <main className="mx-auto max-w-lg space-y-4 p-4">
      <h1 className="text-xl font-black">{pack.platformName}发布材料</h1>
      <p className="text-xs text-zinc-500">只读。链接大约 15 分钟后失效。</p>
      <section><h2 className="text-sm font-bold">标题</h2><p>{pack.title || '未填写标题'}</p><Button onClick={() => void copy(pack.title)}>复制标题</Button></section>
      <section><h2 className="text-sm font-bold">正文</h2><p className="whitespace-pre-wrap">{pack.body}</p><Button onClick={() => void copy(pack.body)}>复制正文</Button></section>
      <section><h2 className="text-sm font-bold">话题</h2><p>{pack.hashtags.join(' ') || '没有话题'}</p><Button onClick={() => void copy(pack.hashtags.join(' '))}>复制话题</Button></section>
      {pack.aiLabel ? <section><h2 className="text-sm font-bold">显式标识</h2><p>{pack.aiLabel}</p><Button onClick={() => void copy(pack.aiLabel || '')}>复制标识</Button></section> : null}
      {pack.coverUrl ? <section><h2 className="text-sm font-bold">封面</h2><a href={pack.coverUrl}>保存图片</a></section> : <p className="text-sm text-zinc-500">没有可保存的封面</p>}
      {(pack.videos ?? []).map((video) => (
        <section key={video.id}>
          <h2 className="text-sm font-bold">短视频 {video.durationSeconds} 秒</h2>
          <p className="text-xs">{video.aiGeneratedLabel || '本视频由 AI 生成'}</p>
          {video.videoUrl ? <video className="mt-2 w-full" controls poster={video.posterUrl || undefined} src={video.videoUrl} /> : null}
        </section>
      ))}
    </main>
  );
}
