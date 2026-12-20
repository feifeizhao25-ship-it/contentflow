'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { message } from '@/lib/antd-app';

export default function ComplianceCenterPage() {
  const [packs, setPacks] = useState<Array<{ id: string; name: string; hint: string }>>([]);
  const [packId, setPackId] = useState('general');
  const [words, setWords] = useState<Array<{ id: string; word: string; category: string; replacement: string }>>([]);
  const [word, setWord] = useState('');
  const [replacement, setReplacement] = useState('');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [archives, setArchives] = useState<any[]>([]);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [pack, list, archive] = await Promise.all([
      apiClient.get<any>('/compliance-center/pack'),
      apiClient.get<any>('/compliance-center/words'),
      apiClient.get<any>('/compliance-center/archives'),
    ]);
    setPacks(pack.packs ?? []);
    setPackId(pack.packId ?? 'general');
    setWords(list.words ?? []);
    setArchives(archive.rows ?? []);
    setNotice(archive.notice ?? '');
  }, []);

  useEffect(() => { void load().catch((error) => setNotice(safeErrorText(error, '合规中心暂时无法加载'))); }, [load]);

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <h1 className="text-2xl font-black">合规中心</h1>
      <p className="text-sm text-zinc-600">按内容领域切换规则包，并维护团队自定义敏感词。检查结果用于发布前提示，不构成法律意见。</p>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
        <h2 className="font-bold">行业规则包</h2>
        <div className="flex flex-wrap gap-2">
          {packs.map((pack) => (
            <Button key={pack.id} type={pack.id === packId ? 'primary' : 'default'} onClick={() => {
              void apiClient.put('/compliance-center/pack', { packId: pack.id }).then(() => { setPackId(pack.id); message.success(`已切换到${pack.name}`); }).catch((error) => message.error(safeErrorText(error, '切换规则包失败')));
            }}>{pack.name}</Button>
          ))}
        </div>
      </section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
        <h2 className="font-bold">自定义敏感词</h2>
        <div className="flex flex-wrap gap-2">
          <input aria-label="敏感词" className="rounded border px-2 py-1" value={word} onChange={(e) => setWord(e.target.value)} placeholder="敏感词" />
          <input aria-label="建议替代词" className="rounded border px-2 py-1" value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="建议替代词" />
          <Button onClick={() => {
            void apiClient.post('/compliance-center/words', { word, replacement, category: '自定义' }).then(() => { setWord(''); setReplacement(''); return load(); }).catch((error) => message.error(safeErrorText(error, '保存失败')));
          }}>保存</Button>
        </div>
        <ul className="text-sm space-y-1">
          {words.length === 0 ? <li>还没有自定义敏感词</li> : words.map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span>{item.word} → {item.replacement || '请改为可核验说法'}（{item.category}）</span>
              <button type="button" className="underline" onClick={() => void apiClient.delete(`/compliance-center/words/${item.id}`).then(load)}>删除</button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
        <h2 className="font-bold">一键合规改写</h2>
        <textarea aria-label="待改写正文" className="w-full rounded border p-2 text-sm" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
        <Button onClick={() => void apiClient.post('/compliance-center/rewrite-preview', { text }).then(setPreview).catch((error) => message.error(safeErrorText(error, '改写失败')))}>生成改写对比</Button>
        {preview ? (
          <div className="text-sm space-y-2">
            <p>{preview.notice}</p>
            <p className="leading-7">{(preview.diff ?? []).map((part: any, index: number) => (
              <span key={index} className={part.type === 'delete' ? 'bg-red-100 line-through' : part.type === 'insert' ? 'bg-emerald-100' : ''}>{part.text}</span>
            ))}</p>
            <Button type="primary" onClick={() => { setText(preview.rewritten); message.success('已采纳改写稿，请再核对一遍'); }}>采纳改写</Button>
          </div>
        ) : null}
      </section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
        <h2 className="font-bold">合规档案</h2>
        {notice ? <p className="text-sm text-zinc-600">{notice}</p> : null}
        <ul className="text-sm space-y-1">
          {archives.map((row) => <li key={row.id}>{row.title} · {row.status} · 命中 {row.hitCount} 条</li>)}
        </ul>
        <Button onClick={() => void apiClient.download('/compliance-center/archives/export', '合规证明档案.json')}>导出合规证明档案</Button>
      </section>
    </div>
  );
}
