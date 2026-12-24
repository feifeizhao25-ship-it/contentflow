'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, Select } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { VoiceMicButton, appendVoice } from '@/components/voice/VoiceControls';

interface Idea {
  id: string;
  text: string;
  url?: string | null;
  summary?: string | null;
  tags?: string[];
  priority?: string;
}

export function TopicInbox({ nativeTone = false }: { nativeTone?: boolean }) {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [tag, setTag] = useState('');
  const [priority, setPriority] = useState('normal');
  const [date, setDate] = useState('');

  const load = async () => {
    try {
      const rows = await apiClient.get<Idea[]>('/hot/ideas');
      setIdeas(Array.isArray(rows) ? rows : []);
    } catch {
      setIdeas([]);
    }
  };

  useEffect(() => { void load(); }, []);

  const add = async () => {
    try {
      await apiClient.post('/hot/ideas', { text, url, summary, tags: tag ? [tag] : [], priority });
      setText(''); setUrl(''); setSummary(''); setTag('');
      message.success('已收入选题');
      await load();
    } catch (error) {
      message.error(safeErrorText(error, '没有保存选题'));
    }
  };

  const toStudio = (idea: Idea) => {
    const topic = idea.summary || idea.text;
    router.push(`/studio?topic=${encodeURIComponent(topic)}${nativeTone ? '&native=1' : ''}`);
  };

  const toCalendar = async (idea: Idea) => {
    if (!date) { message.info('请先选择日期'); return; }
    try {
      await apiClient.post(`/hot/ideas/${idea.id}/schedule`, { scheduledOn: `${date}T09:00:00+08:00` });
      await apiClient.post('/publish/placeholders', { title: idea.text.slice(0, 80), platform: 'xhs', scheduledAt: `${date}T09:00:00+08:00` });
      message.success('已排进日历');
    } catch (error) {
      message.error(safeErrorText(error, '没有排进日历'));
    }
  };

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-5" data-testid="topic-inbox">
      <h2 className="text-lg font-black">手动录入热点或行业选题</h2>
      <p className="mt-1 text-sm text-zinc-500">没有授权热榜时，请自己录入选题和来源。链接只保存网址和你填写的摘要，不会打开第三方页面。</p>
      <Input className="mt-3" aria-label="来源平台或机构" placeholder="来源平台或机构，例如：自行观察 / 行业协会简报" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <div className="mt-3 space-y-2">
        <div className="flex gap-2" data-testid="topic-voice">
          <Input aria-label="选题文字" placeholder="粘贴文字" value={text} onChange={(e) => setText(e.target.value)} />
          <VoiceMicButton onFinal={(spoken) => setText((current) => appendVoice(current, spoken))} />
        </div>
        <p className="text-xs text-zinc-500">语音输入使用浏览器语音识别。不支持时请直接键入，不会改用付费语音服务。</p>
        <Input aria-label="选题链接" placeholder="https:// 开头的链接" value={url} onChange={(e) => setUrl(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Input aria-label="标签" placeholder="标签" value={tag} onChange={(e) => setTag(e.target.value)} className="max-w-40" />
          <Select aria-label="优先级" value={priority} onChange={setPriority} options={[{ value: 'low', label: '低' }, { value: 'normal', label: '普通' }, { value: 'high', label: '高' }]} />
          <Button type="primary" onClick={() => void add()}>添加选题</Button>
        </div>
      </div>
      {ideas.length === 0 ? <p className="mt-4 text-sm text-zinc-500">还没有选题。</p> : (
        <ul className="mt-4 space-y-3">
          {ideas.map((idea) => (
            <li key={idea.id} className="rounded-2xl border border-zinc-100 p-3" draggable onDragStart={(event) => event.dataTransfer.setData('text/topic-title', idea.text)}>
              <p className="text-sm">{idea.text}</p>
              {idea.summary ? <p className="text-xs text-zinc-500">来源平台/机构：{idea.summary}</p> : null}
              {idea.url ? <p className="text-xs text-zinc-500">{idea.url}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <input aria-label="排进日历的日期" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                <Button size="small" onClick={() => void toCalendar(idea)}>排进日历</Button>
                <Button size="small" onClick={() => toStudio(idea)}>{nativeTone ? '一键进入去 AI 味创作' : '带入创作'}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
