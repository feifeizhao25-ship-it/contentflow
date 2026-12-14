'use client';

import React, { useEffect, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

interface Notice {
  id: string;
  type: string;
  title: string;
  content: string;
  read: boolean;
  createdAt: string;
}

const TYPE_LABEL: Record<string, string> = {
  mention: '提及',
  comment: '批注',
  approval: '待审核',
};

export default function NotificationsPage() {
  const [rows, setRows] = useState<Notice[]>([]);
  const [error, setError] = useState('');

  const load = () => {
    apiClient.get<{ notifications?: Notice[] }>('/notifications').then((res) => {
      setRows(Array.isArray(res?.notifications) ? res.notifications : []);
      setError('');
    }).catch((err) => setError(safeErrorText(err, '通知没有读取成功')));
  };

  useEffect(() => { load(); }, []);

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <h1 className="text-2xl font-bold">通知</h1>
      <p className="mt-2 text-sm text-zinc-600">这里只显示发给你的提及、批注和待审核。</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      {rows.length === 0 && !error ? <p className="mt-4 text-sm text-zinc-500">还没有通知。</p> : (
        <ul className="mt-4 space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-2xl border border-zinc-200 p-3">
              <p className="text-sm font-medium">{TYPE_LABEL[row.type] || '通知'} · {row.title}</p>
              <p className="mt-1 text-sm text-zinc-700">{row.content}</p>
              {!row.read && <Button className="mt-2" size="small" onClick={() => void apiClient.post(`/notifications/${row.id}/read`, {}).then(load)}>标为已读</Button>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
