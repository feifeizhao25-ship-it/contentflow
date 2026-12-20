'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Input, Tag } from 'antd';
import { message, modal } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { storyboardPayload } from '@/lib/storyboard-request';

const NOTICE = '不列入会员，单独计费，单条最长 20 秒';
const PAYMENT = '当前为模拟支付，未接入真实扣款';
const LABEL = '本视频由 AI 生成';

const DURATIONS = [
  { seconds: 6, price: 3.9, sku: 'single_6s' },
  { seconds: 10, price: 5.9, sku: 'single_10s' },
  { seconds: 15, price: 8.9, sku: 'single_15s' },
  { seconds: 20, price: 11.9, sku: 'single_20s' },
] as const;

const PACKS = [
  { sku: 'pack_60s', name: '视频加油包 A', seconds: 60, price: 29.9, days: 90 },
  { sku: 'pack_200s', name: '视频加油包 B', seconds: 200, price: 89, days: 180 },
] as const;

const PLATFORMS = [
  { name: '抖音', ratio: '9:16' as const },
  { name: '视频号', ratio: '9:16' as const },
  { name: '小红书', ratio: '9:16' as const },
  { name: '公众号', ratio: '16:9' as const },
  { name: 'B站', ratio: '16:9' as const },
  { name: '知乎', ratio: '16:9' as const },
  { name: '头条号', ratio: '16:9' as const },
  { name: '百家号', ratio: '16:9' as const },
  { name: '微博', ratio: null },
];

interface Wallet {
  balanceSeconds?: number;
  notice?: string;
  paymentNotice?: string;
  includedInMembership?: boolean;
}

interface VideoJob {
  id: string;
  status: string;
  durationSeconds: number;
  aspectRatio: string;
  posterUrl?: string | null;
  videoUrl?: string | null;
  playbackUrl?: string | null;
  aiGeneratedLabel?: string;
}

function statusText(status: string) {
  if (status === 'completed') return '已完成';
  if (status === 'processing') return '生成中';
  if (status === 'failed') return '未完成';
  return '处理中';
}

export function ShortVideoPanel({ contentId, promptHint, articleTitle, articleBody }: { contentId?: string; promptHint?: string; articleTitle?: string; articleBody?: string }) {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [seconds, setSeconds] = useState<6 | 10 | 15 | 20>(6);
  const [platform, setPlatform] = useState('抖音');
  const [aspect, setAspect] = useState<'9:16' | '16:9'>('9:16');
  const [prompt, setPrompt] = useState(promptHint || '');
  const [busy, setBusy] = useState(false);

  const locked = PLATFORMS.find((item) => item.name === platform)?.ratio ?? null;
  const ratio = locked || aspect;
  const price = DURATIONS.find((item) => item.seconds === seconds)?.price ?? 0;

  const load = useCallback(async () => {
    const [nextWallet, nextJobs] = await Promise.all([
      apiClient.get<Wallet>('/video/wallet'),
      apiClient.get<{ jobs: VideoJob[] }>('/video/jobs'),
    ]);
    setWallet(nextWallet);
    setJobs(Array.isArray(nextJobs?.jobs) ? nextJobs.jobs : []);
  }, []);

  useEffect(() => {
    if (promptHint && !prompt) setPrompt(promptHint.slice(0, 300));
  }, [promptHint, prompt]);

  useEffect(() => {
    load().catch(() => setWallet(null));
  }, [load]);

  const choosePlatform = (name: string) => {
    setPlatform(name);
    const fixed = PLATFORMS.find((item) => item.name === name)?.ratio;
    if (fixed) setAspect(fixed);
  };

  const purchase = (sku: string, title: string) => {
    modal.confirm({
      title: '模拟支付',
      content: `${title}。${PAYMENT}`,
      okText: '确认模拟支付',
      cancelText: '取消',
      onOk: async () => {
        await apiClient.post('/video/purchase', { sku });
        message.success('已记入视频秒数，未发生真实扣款');
        await load();
      },
    });
  };

  const openPurchase = () => {
    modal.info({
      title: '购买视频时长',
      okText: '关闭',
      content: (
        <div className="space-y-2 text-sm">
          <p>{PAYMENT}</p>
          <p>{NOTICE}</p>
          {DURATIONS.map((item) => (
            <div key={item.sku}>
              <Button size="small" onClick={() => purchase(item.sku, `${item.seconds} 秒 ¥${item.price}`)}>{item.seconds} 秒 ¥{item.price}</Button>
            </div>
          ))}
          {PACKS.map((item) => (
            <div key={item.sku}>
              <Button size="small" onClick={() => purchase(item.sku, `${item.name} ${item.seconds} 秒 ¥${item.price}，有效期 ${item.days} 天`)}>{item.name} {item.seconds} 秒 ¥{item.price}</Button>
            </div>
          ))}
        </div>
      ),
    });
  };

  const generate = () => {
    const text = prompt.trim();
    if (!text) {
      message.warning('请填写视频描述');
      return;
    }
    modal.confirm({
      title: '确认生成短视频',
      content: `本次 ${seconds} 秒，单条参考价 ¥${price}，将从单独的视频秒数余额扣除 ${seconds} 秒。${NOTICE}`,
      okText: '确认费用并生成',
      cancelText: '取消',
      onOk: async () => {
        setBusy(true);
        try {
          await apiClient.post('/video/generate', {
            prompt: text,
            durationSeconds: seconds,
            platform,
            aspectRatio: ratio,
            confirmFee: true,
            ...(contentId ? { contentId } : {}),
          });
          message.success('短视频已提交');
          await load();
        } catch (error) {
          message.error(safeErrorText(error, '视频生成失败，请稍后重试'));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const balance = useMemo(() => wallet?.balanceSeconds ?? 0, [wallet]);

  return (
    <Card className="rounded-2xl" data-testid="short-video-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold">AI 短视频（≤20 秒·单独计费）</h3>
        <Tag>不列入会员，单独计费</Tag>
      </div>
      <p className="mt-2 text-xs text-zinc-600">{NOTICE}</p>
      <p className="mt-1 text-sm">视频秒数余额 {balance} 秒</p>
      <Input.TextArea className="mt-3" rows={3} value={prompt} maxLength={1500} placeholder="描述画面里的场景、主体和光线" onChange={(event) => setPrompt(event.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        {DURATIONS.map((item) => (
          <Button key={item.seconds} type={seconds === item.seconds ? 'primary' : 'default'} onClick={() => setSeconds(item.seconds)}>{item.seconds} 秒 ¥{item.price}</Button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {PLATFORMS.map((item) => (
          <Button key={item.name} type={platform === item.name ? 'primary' : 'default'} onClick={() => choosePlatform(item.name)}>{item.name}</Button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Button type={ratio === '9:16' ? 'primary' : 'default'} disabled={locked === '16:9'} onClick={() => setAspect('9:16')}>9:16 竖屏</Button>
        <Button type={ratio === '16:9' ? 'primary' : 'default'} disabled={locked === '9:16'} onClick={() => setAspect('16:9')}>16:9 横屏</Button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={openPurchase}>购买时长</Button>
        <Button type="primary" loading={busy} onClick={generate}>生成短视频</Button>
      </div>
      <StoryboardBlock promptHint={promptHint} platform={platform} contentId={contentId} articleTitle={articleTitle} articleBody={articleBody} />
      <div className="mt-4 space-y-3">
        {jobs.map((job) => (
          <article key={job.id} className="rounded-xl border border-zinc-200 p-3">
            {job.posterUrl ? <img src={job.posterUrl} alt="短视频封面" className="mb-2 h-36 w-full rounded-lg object-cover" /> : null}
            <p className="text-sm">{job.durationSeconds} 秒 · {job.aspectRatio} · {statusText(job.status)}</p>
            <p className="text-xs text-zinc-600">{job.aiGeneratedLabel || LABEL}</p>
            {job.videoUrl ? <video className="mt-2 w-full rounded-lg" controls poster={job.posterUrl || undefined} src={job.playbackUrl || job.videoUrl} /> : null}
          </article>
        ))}
      </div>
    </Card>
  );
}

function StoryboardBlock({ promptHint, platform, contentId, articleTitle, articleBody }: { promptHint?: string; platform: string; contentId?: string; articleTitle?: string; articleBody?: string }) {
  const [topic, setTopic] = useState(articleTitle || promptHint || '');
  const [board, setBoard] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const next = String(articleTitle || '').trim();
    if (next) setTopic((current) => current || next);
  }, [articleTitle]);
  return (
    <section className="mt-4 rounded-xl border border-zinc-200 p-3 space-y-2">
      <h3 className="font-bold text-sm">多镜头分镜</h3>
      <p className="text-xs text-zinc-600">先生成镜头号、画面、口播、时长和字幕，再按镜头调用短视频。未生成的镜头不会显示假视频。</p>
      <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="分镜主题" />
      <div className="flex flex-wrap gap-2">
        <Button loading={busy} onClick={() => {
          setBusy(true);
          const payload = storyboardPayload({
            topic: topic || articleTitle || promptHint,
            title: articleTitle || topic,
            body: articleBody || promptHint,
            platform,
            contentId,
          });
          void apiClient.post('/video/storyboards', payload).then(setBoard).catch((error) => message.error(safeErrorText(error, '分镜生成失败'))).finally(() => setBusy(false));
        }}>生成分镜脚本</Button>
        {board?.id ? <Button onClick={() => {
          modal.confirm({
            title: '按分镜连续生成短视频？',
            content: '每个镜头都会按当前秒数余额单独计费。请确认后再生成。',
            okText: '确认生成',
            cancelText: '取消',
            onOk: () => apiClient.post(`/video/storyboards/${board.id}/generate-all`, { confirmFee: true }).then((res: any) => setBoard(res.storyboard)),
          });
        }}>连续生成全部分镜</Button> : null}
        {board?.id ? <Button onClick={() => void apiClient.download(`/video/storyboards/${board.id}/export`, '分镜脚本.json')}>导出分镜</Button> : null}
      </div>
      {(board?.shots ?? []).map((shot: any) => (
        <article key={shot.index} className="rounded-lg bg-zinc-50 p-2 text-xs space-y-1">
          <p>镜头 {shot.index} · {shot.durationSeconds} 秒 · {shot.status || '未生成'}</p>
          <p>画面：{shot.visual}</p>
          <p>口播：{shot.voiceover}</p>
          <p>字幕：{shot.subtitle}</p>
          {shot.videoUrl ? <video className="w-full rounded" controls src={shot.videoUrl} /> : null}
          {board?.id ? <Button size="small" onClick={() => void apiClient.post(`/video/storyboards/${board.id}/shots/${shot.index}/generate`, { confirmFee: true }).then((res: any) => setBoard(res.storyboard)).catch((error) => message.error(safeErrorText(error, '这一镜没有生成成功')))}>生成这一镜</Button> : null}
        </article>
      ))}
    </section>
  );
}
