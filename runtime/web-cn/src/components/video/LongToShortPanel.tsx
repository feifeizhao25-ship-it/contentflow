'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Progress, Select, Tag } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { apiErrorText, safeErrorText } from '@/lib/api-error';

interface Capability {
  ffmpeg?: boolean;
  sttConfigured?: boolean;
  ffmpegMessage?: string | null;
  sttMessage?: string | null;
  dailyCapCny?: number;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

interface PlatformPack {
  title: string;
  topics: string[];
  caption: string;
}

interface Highlight {
  index: number;
  start: number;
  end: number;
  duration: number;
  hook3s: string;
  score: number;
  reason: string;
  transcript: string;
  videoUrl?: string | null;
  playbackUrl?: string | null;
  platforms: Record<string, PlatformPack>;
}

interface ClipJob {
  id: string;
  status: string;
  progress: number;
  sourceName?: string | null;
  durationSeconds?: number | null;
  transcript?: { text?: string; segments?: TranscriptSegment[] } | null;
  highlights: Highlight[];
  errorMessage?: string | null;
  costCny?: number;
}

interface VideoJob {
  id: string;
  status: string;
  prompt?: string;
  videoUrl?: string | null;
}

const PLATFORM_LABEL: Record<string, string> = {
  douyin: '抖音',
  xhs: '小红书',
  weixin: '视频号',
  bilibili: 'B站',
  kuaishou: '快手',
};

function statusText(status: string) {
  if (status === 'queued') return '排队中';
  if (status === 'extracting') return '正在抽取口播';
  if (status === 'transcribing') return '正在转写字幕';
  if (status === 'highlighting') return '正在识别高光';
  if (status === 'rendering') return '正在生成竖屏成片';
  if (status === 'completed') return '已完成';
  if (status === 'failed') return '未完成';
  return '处理中';
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function readEnvelope(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(apiErrorText(data) || '服务响应异常，请稍后重试');
  if (data && typeof data === 'object' && data.success === true && Object.prototype.hasOwnProperty.call(data, 'data')) {
    return data.data;
  }
  return data;
}

export function LongToShortPanel() {
  const [capability, setCapability] = useState<Capability | null>(null);
  const [jobs, setJobs] = useState<ClipJob[]>([]);
  const [videoJobs, setVideoJobs] = useState<VideoJob[]>([]);
  const [activeId, setActiveId] = useState('');
  const [cropMode, setCropMode] = useState<'center' | 'safe'>('center');
  const [sourceJobId, setSourceJobId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const active = useMemo(() => jobs.find((job) => job.id === activeId) || jobs[0] || null, [jobs, activeId]);

  const load = useCallback(async () => {
    const [caps, clipList, videoList] = await Promise.all([
      apiClient.get<Capability>('/video/clips/capabilities'),
      apiClient.get<{ jobs: ClipJob[] }>('/video/clips'),
      apiClient.get<{ jobs: VideoJob[] }>('/video/jobs'),
    ]);
    setCapability(caps);
    const nextJobs = Array.isArray(clipList?.jobs) ? clipList.jobs : [];
    setJobs(nextJobs);
    setVideoJobs(Array.isArray(videoList?.jobs) ? videoList.jobs.filter((job) => job.status === 'completed' && job.videoUrl) : []);
    setLoaded(true);
    if (!activeId && nextJobs[0]) setActiveId(nextJobs[0].id);
  }, [activeId]);

  useEffect(() => {
    load().catch((error) => {
      setLoaded(true);
      message.error(safeErrorText(error, '切片任务加载失败'));
    });
  }, [load]);

  useEffect(() => {
    if (!active || active.status === 'completed' || active.status === 'failed') return;
    const timer = window.setInterval(() => {
      apiClient.get<ClipJob>(`/video/clips/${active.id}`).then((job) => {
        setJobs((rows) => rows.map((row) => (row.id === job.id ? job : row)));
      }).catch(() => undefined);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [active]);

  const startUpload = async (file: File) => {
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('cropMode', cropMode);
      form.append('name', file.name);
      const created = await readEnvelope(await fetch('/api/v1/video/clips', { method: 'POST', body: form, credentials: 'include' }));
      setActiveId(created.id);
      await load();
      message.success('已开始智能切片，进度会自动刷新');
    } catch (error) {
      message.error(safeErrorText(error, '上传失败，请稍后重试'));
    } finally {
      setBusy(false);
    }
  };

  const startExisting = async () => {
    if (!sourceJobId) {
      message.warning('请先选择一条已经保存的视频');
      return;
    }
    setBusy(true);
    try {
      const created = await apiClient.post<ClipJob>('/video/clips', { sourceJobId, cropMode });
      setActiveId(created.id);
      await load();
      message.success('已开始智能切片，进度会自动刷新');
    } catch (error) {
      message.error(safeErrorText(error, '发起切片失败'));
    } finally {
      setBusy(false);
    }
  };

  const toDrafts = async (highlightIndex: number) => {
    if (!active) return;
    setBusy(true);
    try {
      const result = await apiClient.post<{ notice?: string }>(`/video/clips/${active.id}/drafts`, { highlightIndex });
      message.success(result.notice || '已转入多端发布草稿');
    } catch (error) {
      message.error(safeErrorText(error, '转入草稿失败'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="rounded-[24px] border-none">
        <h1 className="text-2xl font-black">AI 长转短智能切片</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          上传口播长视频，或选择已经保存的成片。系统会转写带时间戳的字幕，挑出 3 到 5 个高光片段，生成 9:16 竖屏成片，并给出抖音、小红书、视频号、B站、快手的差异化标题。
        </p>
        {capability?.sttMessage && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{capability.sttMessage}</p>}
        {capability?.ffmpegMessage && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{capability.ffmpegMessage}</p>}
        <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
          <label className="inline-flex cursor-pointer items-center rounded-xl bg-[#1f4d4f] px-4 py-2 text-sm font-semibold text-white">
            上传长视频
            <input
              type="file"
              accept="video/mp4,video/quicktime"
              className="hidden"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void startUpload(file);
                event.target.value = '';
              }}
            />
          </label>
          <Select
            className="min-w-[220px]"
            placeholder="选择已保存视频"
            value={sourceJobId || undefined}
            onChange={setSourceJobId}
            options={videoJobs.map((job) => ({ value: job.id, label: job.prompt || '已保存视频' }))}
            aria-label="选择已保存视频"
          />
          <Select
            value={cropMode}
            onChange={setCropMode}
            options={[
              { value: 'center', label: '居中裁成竖屏' },
              { value: 'safe', label: '安全区裁成竖屏' },
            ]}
            aria-label="竖屏裁切方式"
          />
          <Button onClick={() => void startExisting()} loading={busy}>用已保存视频切片</Button>
        </div>
      </Card>

      {!loaded && <Card className="rounded-[24px] border-none"><p className="text-sm text-zinc-600">正在读取切片任务。</p></Card>}

      {loaded && jobs.length === 0 && (
        <Card className="rounded-[24px] border-none">
          <h2 className="text-lg font-bold">还没有切片任务</h2>
          <p className="mt-2 text-sm leading-6 text-zinc-600">上传一段有口播的长视频后，这里会显示转写时间轴、高光评分和竖屏成片。没有历史任务时不会展示示例数据。</p>
        </Card>
      )}

      {active && (
        <Card className="rounded-[24px] border-none">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">{active.sourceName || '当前切片任务'}</h2>
              <p className="text-sm text-zinc-600">{statusText(active.status)}{active.durationSeconds ? ` · 原片 ${Math.round(active.durationSeconds)} 秒` : ''}</p>
            </div>
            <Tag>{statusText(active.status)}</Tag>
          </div>
          <Progress className="mt-3" percent={active.progress} status={active.status === 'failed' ? 'exception' : active.status === 'completed' ? 'success' : 'active'} />
          {active.errorMessage && <p className="mt-2 text-sm text-red-600">{active.errorMessage}</p>}

          <div className="mt-4">
            <h3 className="font-semibold">转写时间轴</h3>
            {active.transcript?.segments?.length ? (
              <ol className="mt-2 max-h-64 space-y-2 overflow-auto text-sm">
                {active.transcript.segments.map((seg, index) => (
                  <li key={`${seg.start}-${index}`} className="rounded-xl bg-zinc-50 px-3 py-2">
                    <span className="mr-2 text-zinc-500">{formatTime(seg.start)} – {formatTime(seg.end)}</span>
                    {seg.text}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-sm text-zinc-600">转写完成后，这里会按时间列出每一句口播。</p>
            )}
          </div>
        </Card>
      )}

      {active?.highlights?.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {active.highlights.map((clip) => (
            <Card key={clip.index} className="rounded-[24px] border-none">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold">高光片段 {clip.index + 1}</h3>
                <Tag color="gold">爆款潜力 {clip.score}</Tag>
              </div>
              <p className="mt-2 text-sm text-zinc-600">{formatTime(clip.start)} – {formatTime(clip.end)} · {Math.round(clip.duration)} 秒</p>
              <p className="mt-2 text-sm"><span className="font-semibold">黄金前 3 秒：</span>{clip.hook3s}</p>
              <p className="mt-1 text-sm text-zinc-600">{clip.reason}</p>
              {clip.playbackUrl || clip.videoUrl ? (
                <video className="mt-3 w-full rounded-xl bg-black" src={clip.playbackUrl || clip.videoUrl || ''} controls playsInline />
              ) : (
                <p className="mt-3 text-sm text-zinc-600">竖屏成片生成后可在这里预览。</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {(clip.playbackUrl || clip.videoUrl) && (
                  <a className="rounded-xl border border-zinc-300 px-3 py-1 text-sm" href={clip.playbackUrl || clip.videoUrl || ''} download>
                    下载竖屏成片
                  </a>
                )}
                <Button type="primary" disabled={busy || active.status !== 'completed'} onClick={() => void toDrafts(clip.index)}>
                  转入多端发布草稿
                </Button>
              </div>
              <div className="mt-3 space-y-2 text-sm">
                {Object.entries(clip.platforms || {}).map(([platform, pack]) => (
                  <div key={platform} className="rounded-xl bg-zinc-50 px-3 py-2">
                    <div className="font-semibold">{PLATFORM_LABEL[platform] || platform}</div>
                    <div>{pack.title}</div>
                    <div className="text-zinc-600">{pack.topics.join(' ')}</div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {jobs.length > 1 && (
        <Card className="rounded-[24px] border-none">
          <h3 className="font-semibold">历史切片任务</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {jobs.map((job) => (
              <Button key={job.id} type={job.id === active?.id ? 'primary' : 'default'} onClick={() => setActiveId(job.id)}>
                {job.sourceName || statusText(job.status)}
              </Button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
