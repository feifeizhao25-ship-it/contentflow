'use client';

import React, { useEffect, useState } from 'react';
import { Button, Input, Select } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

export default function ReportPage() {
  const [category, setCategory] = useState('内容');
  const [text, setText] = useState('');
  const [contact, setContact] = useState<{ email: string | null; phone: string | null }>({ email: null, phone: null });

  useEffect(() => {
    apiClient.get<{ email: string | null; phone: string | null }>('/support/contact', { redirectOn401: false })
      .then((res) => setContact({ email: res?.email || null, phone: res?.phone || null }))
      .catch(() => setContact({ email: null, phone: null }));
  }, []);

  const submit = async () => {
    try {
      await apiClient.post('/support/reports', { category, text }, { redirectOn401: false });
      setText('');
      message.success('已记下这条投诉');
    } catch (error) {
      const status = (error as { status?: number })?.status;
      message.error(status === 401 ? '请先登录后再提交' : safeErrorText(error, '没有保存'));
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-2xl font-black">举报投诉</h1>
      <p className="mt-2 text-sm text-zinc-600">提交后保存在你的工作区记录里。</p>
      {(contact.email || contact.phone) && (
        <p className="mt-3 text-sm">
          {contact.email ? `邮箱 ${contact.email}` : ''}
          {contact.email && contact.phone ? ' · ' : ''}
          {contact.phone ? `电话 ${contact.phone}` : ''}
        </p>
      )}
      <div className="mt-4 space-y-3">
        <Select aria-label="投诉类型" value={category} onChange={setCategory} options={[{ value: '内容', label: '内容' }, { value: '账号', label: '账号' }, { value: '其他', label: '其他' }]} />
        <Input.TextArea aria-label="投诉内容" rows={5} value={text} onChange={(event) => setText(event.target.value)} placeholder="写下要投诉的事" />
        <Button type="primary" onClick={() => void submit()}>提交</Button>
      </div>
    </main>
  );
}
