'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Input, Select } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { message } from '@/lib/antd-app';
import { platformNameZh } from '@/lib/platform-variants';
import { contentStatusText } from '@/lib/status-labels';
import { PrePublishReportView } from '@/components/compliance/PrePublishReportView';
import { ChineseDateField } from '@/components/form/ChineseDateField';

const { TextArea } = Input;

function DiffView({ preview }: { preview: any }) {
  const [mode, setMode] = useState<'inline' | 'side'>('inline');
  return (
    <div className="text-sm space-y-2">
      <p>{preview.notice}</p>
      <div className="flex gap-2">
        <Button size="small" type={mode === 'inline' ? 'primary' : 'default'} onClick={() => setMode('inline')}>对照高亮</Button>
        <Button size="small" type={mode === 'side' ? 'primary' : 'default'} onClick={() => setMode('side')}>原文与改写后</Button>
      </div>
      {mode === 'side' ? (
        <div className="grid gap-3 md:grid-cols-2">
          <article className="rounded border p-2"><h3 className="font-bold">原文</h3><p className="whitespace-pre-wrap leading-7">{preview.original}</p></article>
          <article className="rounded border p-2"><h3 className="font-bold">改写后</h3><p className="whitespace-pre-wrap leading-7">{preview.rewritten}</p></article>
        </div>
      ) : (
        <p className="leading-7">{(preview.diff ?? []).map((part: any, index: number) => (
          <span key={index} className={part.type === 'delete' ? 'mx-0.5 rounded bg-red-100 px-0.5 line-through' : part.type === 'insert' ? 'mx-0.5 rounded bg-emerald-100 px-0.5' : ''}>{part.text}</span>
        ))}</p>
      )}
      {preview.hits?.length ? <p>命中：{preview.hits.map((hit: any) => hit.word).join('、')}</p> : null}
    </div>
  );
}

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
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [platform, setPlatform] = useState('');
  const [keyword, setKeyword] = useState('');

  const archiveQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (status) params.set('status', status);
    if (platform) params.set('platform', platform);
    if (keyword) params.set('q', keyword);
    const suffix = params.toString();
    return suffix ? `/compliance-center/archives?${suffix}` : '/compliance-center/archives';
  }, [from, to, status, platform, keyword]);

  const loadArchives = useCallback(async () => {
    const archive = await apiClient.get<any>(archiveQuery());
    setArchives(archive.rows ?? []);
    setNotice(archive.notice ?? '');
  }, [archiveQuery]);

  const load = useCallback(async () => {
    const [pack, list] = await Promise.all([
      apiClient.get<any>('/compliance-center/pack'),
      apiClient.get<any>('/compliance-center/words'),
    ]);
    setPacks(pack.packs ?? []);
    setPackId(pack.packId ?? 'general');
    setWords(list.words ?? []);
    await loadArchives();
  }, [loadArchives]);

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
              void apiClient.put('/compliance-center/pack', { packId: pack.id }).then(() => { setPackId(pack.id); message.open({ key: 'pack-switch', type: 'success', content: `已切换到${pack.name}` }); }).catch((error) => message.error(safeErrorText(error, '切换规则包失败')));
            }}>{pack.name}</Button>
          ))}
        </div>
        {packs.find((pack) => pack.id === packId) ? (
          <div className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700">
            <p className="font-medium">{packs.find((pack) => pack.id === packId)?.name}</p>
            <p className="mt-1">{packs.find((pack) => pack.id === packId)?.hint}</p>
            <p className="mt-1 text-xs text-zinc-500">规则包说明用于发布前提示，依据状态为待审核，不构成法律意见。</p>
          </div>
        ) : null}
      </section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
        <h2 className="font-bold">自定义敏感词</h2>
        <div className="flex flex-wrap gap-2">
          <Input aria-label="敏感词" className="min-w-56 flex-1" value={word} onChange={(e) => setWord(e.target.value)} placeholder="敏感词，多个可用逗号或换行分隔" />
          <Input aria-label="建议替代词" className="min-w-40 flex-1" value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="建议替代词" />
          <Button onClick={() => {
            void apiClient.post('/compliance-center/words', { word, replacement, category: '自定义' }).then(() => { setWord(''); setReplacement(''); message.success('已保存'); return load(); }).catch((error) => message.error(safeErrorText(error, '保存失败')));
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
        <TextArea aria-label="待改写正文" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
        <Button onClick={() => void apiClient.post('/compliance-center/rewrite-preview', { text }).then((res) => { setPreview(res); }).catch((error) => message.error(safeErrorText(error, '改写失败')))}>生成改写对比</Button>
        <PrePublishReportView text={text} platform="xhs" onRewrite={setText} />
        {preview ? <DiffView preview={{ ...preview, original: preview.original ?? text }} /> : null}
        {preview ? <Button type="primary" onClick={() => { setText(preview.rewritten); message.success('已采纳改写稿，请再核对一遍'); }}>采纳改写</Button> : null}
      </section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
        <h2 className="font-bold">合规档案</h2>
        <div className="grid gap-2 md:grid-cols-2 text-sm">
          <label>开始日期<div className="mt-1"><ChineseDateField label="开始日期" value={from} onChange={setFrom} /></div></label>
          <label>结束日期<div className="mt-1"><ChineseDateField label="结束日期" value={to} onChange={setTo} /></div></label>
          <label>状态
            <Select
              aria-label="档案状态"
              className="mt-1 w-full"
              value={status}
              onChange={setStatus}
              options={[
                { value: '', label: '全部状态' },
                { value: 'draft', label: '草稿' },
                { value: 'approved', label: '已通过' },
                { value: 'published', label: '已发布' },
              ]}
            />
          </label>
          <label>平台
            <Select
              aria-label="档案平台"
              className="mt-1 w-full"
              value={platform}
              onChange={setPlatform}
              options={[
                { value: '', label: '全部平台' },
                { value: 'douyin', label: '抖音' },
                { value: 'xiaohongshu', label: '小红书' },
                { value: 'wechat_mp', label: '微信公众号' },
                { value: 'bilibili', label: 'B站' },
                { value: 'weibo', label: '微博' },
                { value: 'zhihu', label: '知乎' },
                { value: 'toutiao', label: '今日头条' },
                { value: 'kuaishou', label: '快手' },
              ]}
            />
          </label>
          <label className="md:col-span-2">关键词
            <Input aria-label="档案关键词" className="mt-1" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="标题或正文关键词" />
          </label>
        </div>
        <Button onClick={() => void loadArchives().catch((error) => setNotice(safeErrorText(error, '筛选失败')))}>按条件筛选档案</Button>
        {notice ? <p className="text-sm text-zinc-600">{notice}</p> : null}
        <ul className="text-sm space-y-1">
          {archives.map((row) => <li key={row.id}>{row.title} · {contentStatusText(row.status)} · {(row.platforms || []).map((item: string) => platformNameZh(item)).join('、') || '未标明平台'} · 命中 {row.hitCount} 条</li>)}
        </ul>
        <Button onClick={() => void apiClient.download(`/compliance-center/archives/export${archiveQuery().includes('?') ? archiveQuery().slice(archiveQuery().indexOf('?')) : ''}`, '合规证明档案.json')}>导出合规证明档案</Button>
      </section>
    </div>
  );
}
