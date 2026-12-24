'use client';

import React, { useState } from 'react';
import { Button, Input, Select } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

const PLATFORMS = [
  { value: 'xhs', label: '小红书 3:4' },
  { value: 'wechat_mp', label: '公众号 2.35:1' },
  { value: 'douyin', label: '抖音 9:16' },
  { value: 'bilibili', label: 'B站 16:9' },
  { value: 'weixin', label: '视频号 9:16' },
  { value: 'weibo', label: '微博 1:1' },
];

interface CoverImage {
  url: string;
  quote?: string;
  platformName?: string;
  aspectRatio?: string;
  aiGeneratedLabel?: string;
  source?: string;
}

export function CoverQuotePanel({ topic, script }: { topic: string; script?: string }) {
  const [count, setCount] = useState(3);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('xhs');
  const [notice, setNotice] = useState('');
  const [images, setImages] = useState<CoverImage[]>([]);
  const [busy, setBusy] = useState(false);

  const generateCovers = async () => {
    const nextTopic = (title || topic).trim();
    if (!nextTopic) { message.info('请先填写封面上的标题或主题'); return; }
    setBusy(true);
    try {
      const res = await apiClient.post<any>('/ai/generate-images', { topic: nextTopic, script: script || '', platforms: [platform] });
      const list = Array.isArray(res?.images) ? res.images : [];
      const usable = list.filter((item: CoverImage) => typeof item?.url === 'string' && item.url.startsWith('data:image/'));
      if (!usable.length) throw new Error(res?.complianceWarning || '没有生成可显示的封面');
      setImages(usable);
      setNotice(String(res?.fallbackNotice || '封面已生成，图上带有「AI 生成」标注'));
    } catch (error) {
      const text = safeErrorText(error, '封面生成失败');
      setNotice(text);
      message.error(text);
    } finally {
      setBusy(false);
    }
  };

  const generateCarousel = async () => {
    const nextTopic = (title || topic).trim();
    if (!nextTopic) { message.info('请先填写封面上的标题'); return; }
    setBusy(true);
    try {
      const res = await apiClient.post<any>('/ai/generate/carousel', { count, topic: nextTopic, script: script || title, platform });
      const list = Array.isArray(res?.images) ? res.images : [];
      if (!res?.available || !list.length) {
        const text = String(res?.notice || '金句轮播暂时无法生成');
        setNotice(text);
        message.info(text);
        return;
      }
      setImages(list);
      setNotice(String(res.notice || '金句轮播已生成'));
    } catch (error) {
      const text = safeErrorText(error, '金句轮播生成失败');
      setNotice(text);
      message.error(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-zinc-200 p-3 text-sm" data-testid="cover-quote-panel">
      <h3 className="font-bold">封面与金句轮播</h3>
      <p className="text-xs text-zinc-500">按平台规范尺寸生成封面和金句图。未配置生图密钥时使用本地排版渲染，并明示状态。每张图都带清晰可见的「AI 生成」标注。</p>
      <Input className="mt-2" aria-label="封面上的标题" placeholder="叠在封面上的标题" value={title} onChange={(event) => setTitle(event.target.value)} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Select aria-label="封面平台尺寸" value={platform} onChange={setPlatform} options={PLATFORMS} className="min-w-40" />
        <Button size="small" onClick={() => setCount((value) => Math.min(9, value + 1))}>增加一张</Button>
        <Button size="small" onClick={() => setCount((value) => Math.max(3, value - 1))}>减少一张</Button>
        <span className="text-xs text-zinc-600">当前 {count} 张</span>
        <Button size="small" loading={busy} onClick={() => void generateCovers()}>生成平台封面</Button>
        <Button size="small" loading={busy} onClick={() => void generateCarousel()}>生成金句轮播</Button>
      </div>
      {notice ? <p role="status" className="mt-2 text-xs text-zinc-600">{notice}</p> : null}
      <div className="mt-2 flex gap-2 overflow-x-auto">
        {images.length === 0 ? (
          <p className="text-xs text-zinc-500">还没有生成封面。点上方按钮后，这里会显示真实图片，不会使用占位图。</p>
        ) : images.map((image, index) => (
          <figure key={`${image.url.slice(0, 24)}-${index}`} className="w-36 shrink-0">
            {/* 生成结果是本地排版或模型返回的真实图片数据，不是占位链接 */}
            {/* 与平台适配卡片相同：生成结果是数据地址，不用占位图 */}
            <img src={image.url} alt={`${image.platformName || '平台'}封面，标注 AI 生成`} className="h-40 w-36 rounded-xl object-cover bg-zinc-100" />
            <figcaption className="mt-1 text-xs text-zinc-600">{image.aiGeneratedLabel || 'AI 生成'} · {image.aspectRatio || ''}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
