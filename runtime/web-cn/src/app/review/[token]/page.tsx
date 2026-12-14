'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Button, Input } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

export default function ReviewSharePage() {
  const params = useParams<{ token: string }>();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const token = params?.token;
    if (!token) return;
    apiClient.get<any>(`/review-shares/${token}`).then((res) => {
      setTitle(res.title || '未命名内容');
      setBody(res.body || '');
    }).catch((err) => setError(safeErrorText(err, '审阅链接已失效')));
  }, [params]);

  if (error) return <main className="mx-auto max-w-lg p-6 text-sm">{error}</main>;
  return (
    <main className="mx-auto max-w-lg space-y-3 p-4">
      <h1 className="text-xl font-black">{title || '正在打开审阅'}</h1>
      <p className="whitespace-pre-wrap text-sm">{body}</p>
      <Input.TextArea aria-label="审阅意见" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="审阅意见" />
      <Button onClick={() => void apiClient.post(`/review-shares/${params.token}/notes`, { note }).then(() => setNote('')).catch((err) => setError(safeErrorText(err, '意见没有保存')))}>提交意见</Button>
    </main>
  );
}
