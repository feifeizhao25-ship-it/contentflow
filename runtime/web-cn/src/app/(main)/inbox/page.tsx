'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Input, Select } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { message } from '@/lib/antd-app';
import { copyTextOrThrow } from '@/lib/copy-text';
import { formatCnDate } from '@/lib/cn-display';

const { TextArea } = Input;

const PLATFORMS = [
  { value: '', label: '全部平台' },
  { value: 'wechat_mp', label: '公众号' },
  { value: 'xhs', label: '小红书' },
  { value: 'douyin', label: '抖音' },
  { value: 'bilibili', label: 'B站' },
  { value: 'shipinhao', label: '视频号' },
  { value: 'kuaishou', label: '快手' },
  { value: 'zhihu', label: '知乎' },
  { value: 'baijiahao', label: '百家号' },
];

interface InboxItem {
  id: string;
  platformName: string;
  kindLabel: string;
  status: string;
  statusLabel: string;
  intent: string;
  intentLabel: string;
  authorName: string;
  body: string;
  occurredAt: string;
}

interface InboxList {
  emptyNotice?: string;
  notice?: string;
  total: number;
  unread: number;
  pending: number;
  highIntent: number;
  items: InboxItem[];
}

export default function InboxPage() {
  const [board, setBoard] = useState<InboxList | null>(null);
  const [error, setError] = useState('');
  const [platform, setPlatform] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [intent, setIntent] = useState('');
  const [csv, setCsv] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { draft: string; notices: string[]; disclaimer: string }>>({});

  const load = useCallback(async () => {
    const query = new URLSearchParams();
    if (platform) query.set('platform', platform);
    if (kind) query.set('kind', kind);
    if (status) query.set('status', status);
    if (intent) query.set('intent', intent);
    try {
      const result = await apiClient.get<InboxList>(`/inbox?${query.toString()}`);
      setBoard(result);
      setError('');
    } catch (err) {
      setError(safeErrorText(err, '收件箱暂时无法加载'));
    }
  }, [platform, kind, status, intent]);

  useEffect(() => { void load(); }, [load]);

  const items = board?.items ?? [];
  const empty = Boolean(board && board.total === 0);

  return (
    <main className="mx-auto w-full max-w-6xl min-w-0 space-y-5 px-4 py-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-black text-zinc-900">跨平台互动收件箱</h1>
        <p className="text-sm leading-6 text-zinc-700">汇总公众号、小红书、抖音、B站、视频号、快手、知乎和百家号的评论与私信。回复草稿只供复制，必须由你在对应平台人工确认后发出。</p>
      </header>

      {error ? <p role="alert" className="text-sm text-red-800">{error}</p> : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4"><p className="text-sm text-zinc-600">未读</p><p className="text-2xl font-black">{board?.unread ?? 0}</p></div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4"><p className="text-sm text-zinc-600">待回复</p><p className="text-2xl font-black">{board?.pending ?? 0}</p></div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4"><p className="text-sm text-zinc-600">高意向线索</p><p className="text-2xl font-black">{board?.highIntent ?? 0}</p></div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-4"><p className="text-sm text-zinc-600">当前列表</p><p className="text-2xl font-black">{board?.total ?? 0}</p></div>
      </section>

      <section className="grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm text-zinc-800">平台
          <Select className="mt-1 w-full" value={platform} onChange={setPlatform} options={PLATFORMS} aria-label="按平台筛选" />
        </label>
        <label className="text-sm text-zinc-800">类型
          <Select className="mt-1 w-full" value={kind} onChange={setKind} options={[{ value: '', label: '全部类型' }, { value: 'comment', label: '评论' }, { value: 'dm', label: '私信' }]} aria-label="按类型筛选" />
        </label>
        <label className="text-sm text-zinc-800">状态
          <Select className="mt-1 w-full" value={status} onChange={setStatus} options={[{ value: '', label: '全部状态' }, { value: 'unread', label: '未读' }, { value: 'pending_reply', label: '待回复' }, { value: 'replied', label: '已回复' }, { value: 'archived', label: '已归档' }]} aria-label="按状态筛选" />
        </label>
        <label className="text-sm text-zinc-800">意向
          <Select className="mt-1 w-full" value={intent} onChange={setIntent} options={[{ value: '', label: '全部意向' }, { value: 'high_intent', label: '高意向咨询' }, { value: 'normal', label: '普通互动' }, { value: 'negative', label: '负面预警' }, { value: 'spam', label: '垃圾广告' }]} aria-label="按意向筛选" />
        </label>
      </section>

      {empty ? (
        <section className="rounded-2xl border border-dashed border-zinc-300 bg-white p-5" data-testid="inbox-empty">
          <h2 className="text-lg font-black">还没有互动记录</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-700">{board?.emptyNotice || '还没有导入任何评论或私信。请上传表格，或由浏览器助手、桌面矩阵助手同步你主动采集的互动。这里不会展示示例评论。'}</p>
          <p className="mt-3 text-sm leading-6 text-zinc-800">
            可以先
            <a className="mx-1 font-medium text-indigo-800 underline" href="/extension">打开浏览器助手说明</a>
            或
            <a className="mx-1 font-medium text-indigo-800 underline" href="/desktop-helper">打开桌面矩阵助手说明</a>
            ，只同步你主动采集的真实互动。
          </p>
        </section>
      ) : null}

      <section className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="font-black">导入真实互动</h2>
        <p className="text-sm text-zinc-700">粘贴表格内容。表头需包含平台、类型、正文。示例行请先删掉。</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void apiClient.download('/inbox/csv-template', '互动收件箱模板.csv').catch((err) => setError(safeErrorText(err, '模板下载失败')))}>下载导入模板</Button>
          <Button type="primary" onClick={() => void apiClient.post<{ notice?: string }>('/inbox/import', { csv }).then((res) => { message.success(res.notice || '导入完成'); setCsv(''); return load(); }).catch((err) => setError(safeErrorText(err, '导入失败')))}>导入表格</Button>
        </div>
        <TextArea aria-label="互动表格内容" rows={4} value={csv} onChange={(event) => setCsv(event.target.value)} placeholder="平台,类型,作者,正文,发生时间" />
      </section>

      <section className="space-y-3">
        {items.map((item) => (
          <article key={item.id} className="rounded-2xl border border-zinc-200 bg-white p-4 min-w-0" data-testid="inbox-item">
            <p className="text-sm text-zinc-600">{item.platformName} · {item.kindLabel} · {item.statusLabel} · {item.intentLabel}</p>
            <p className="mt-1 font-bold break-words">{item.authorName}</p>
            <p className="mt-2 text-sm leading-6 text-zinc-800 whitespace-pre-wrap break-words">{item.body}</p>
            <p className="mt-1 text-xs text-zinc-600">{formatCnDate(item.occurredAt, true) || '时间未知'}（北京时间）</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="small" onClick={() => void apiClient.post(`/inbox/${item.id}/read`, {}).then(load)}>标为已读</Button>
              <Button size="small" onClick={() => void apiClient.post(`/inbox/${item.id}/intent`, { intent: 'high_intent' }).then(load)}>标为高意向</Button>
              <Button size="small" onClick={() => void apiClient.post<any>(`/inbox/${item.id}/reply-draft`, {}).then((res) => {
                setDrafts((current) => ({ ...current, [item.id]: { draft: res.draft, notices: res.notices || [], disclaimer: res.disclaimer || '' } }));
              }).catch((err) => setError(safeErrorText(err, '草稿生成失败')))}>生成回复草稿</Button>
              <Button size="small" onClick={() => void apiClient.post(`/inbox/${item.id}/mark-replied`, {}).then(load)}>标记已回复</Button>
              <Button size="small" onClick={() => void apiClient.post(`/inbox/${item.id}/archive`, {}).then(load)}>归档</Button>
            </div>
            {drafts[item.id] ? (
              <div className="mt-3 rounded-xl bg-zinc-50 p-3 text-sm">
                <p className="whitespace-pre-wrap leading-6">{drafts[item.id].draft}</p>
                <p className="mt-2 text-zinc-700">{drafts[item.id].disclaimer}</p>
                <ul className="mt-1 list-disc pl-5 text-zinc-700">{drafts[item.id].notices.map((note) => <li key={note}>{note}</li>)}</ul>
                <Button className="mt-2" size="small" onClick={() => void copyTextOrThrow(drafts[item.id].draft).then(() => apiClient.post(`/inbox/${item.id}/copied`, {})).then(() => message.success('草稿已复制，请到平台人工回填')).catch((err) => setError(safeErrorText(err, '复制失败')))}>复制回填</Button>
              </div>
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}
