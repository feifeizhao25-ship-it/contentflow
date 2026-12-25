'use client';

import React, { useState } from 'react';
import { Button, Tabs } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { SpeakButton, stopSpeech } from '@/components/voice/VoiceControls';

interface NativeToneScore {
  platformName: string;
  total: number;
  dimensions: Array<{ id: string; name: string; score: number; max: number; suggestion: string }>;
  suggestions: string[];
}

interface NativeToneVariant {
  platform: string;
  platformName: string;
  title: string;
  body: string;
  score: NativeToneScore;
}

export function NativeTonePanel({
  text,
  title,
  topic,
  platforms,
  disabled,
  onApply,
}: {
  text: string;
  title?: string;
  topic?: string;
  platforms: string[];
  disabled?: boolean;
  onApply?: (body: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [score, setScore] = useState<NativeToneScore | null>(null);
  const [variants, setVariants] = useState<NativeToneVariant[]>([]);

  const runScore = async () => {
    setError('');
    if (!text.trim()) { setError('请先生成或填写正文'); return; }
    setBusy(true);
    try {
      const result = await apiClient.post<NativeToneScore>('/ai/native-tone/score', { text, platform: platforms[0] || 'xhs' });
      setScore(result);
    } catch (err) {
      setError(safeErrorText(err, '语感评分暂时无法完成'));
    } finally {
      setBusy(false);
    }
  };

  const runRewrite = async () => {
    setError('');
    if (!text.trim()) { setError('请先生成或填写正文'); return; }
    setBusy(true);
    try {
      const result = await apiClient.post<{ notice?: string; originalScore?: NativeToneScore; variants?: NativeToneVariant[] }>('/ai/native-tone/rewrite', {
        text,
        title,
        topic,
        platforms: platforms.length ? platforms : ['xhs'],
      });
      setNotice(result.notice || '已按平台完成重写，请人工确认后再发布。');
      setScore(result.originalScore ?? null);
      setVariants(Array.isArray(result.variants) ? result.variants : []);
    } catch (err) {
      setError(safeErrorText(err, '重写暂时无法完成'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4 text-sm" data-testid="native-tone-panel">
      <h3 className="font-bold">去 AI 味重写与平台原生语感评分</h3>
      <p className="mt-1 text-zinc-600">按小红书、抖音、B站、公众号、视频号分别重排结构和语感，去掉常见套话和机械总分总。所有结果都保留人工智能生成标识，不能用来隐藏 AI 成分，也不代表可以绕过平台检测。</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="primary" disabled={disabled || busy} onClick={() => void runRewrite()}>一键去 AI 味重写</Button>
        <Button disabled={disabled || busy} onClick={() => void runScore()}>查看平台原生语感评分</Button>
      </div>
      {error ? <p className="mt-2 text-amber-800" role="alert">{error}</p> : null}
      {notice ? <p className="mt-2 text-zinc-700">{notice}</p> : null}
      {score ? (
        <div className="mt-3 rounded-xl bg-zinc-50 p-3">
          <p className="font-medium">{score.platformName}语感评分：{score.total} / 100</p>
          <ul className="mt-2 space-y-1">
            {score.dimensions.map((item) => (
              <li key={item.id}>{item.name} {item.score}/{item.max}。{item.suggestion}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {variants.length ? (
        <Tabs
          className="mt-3"
          onChange={() => stopSpeech()}
          items={variants.map((item) => ({
            key: item.platform,
            label: item.platformName,
            children: (
              <div className="space-y-2">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 break-words font-medium">{item.title}</p>
                  <SpeakButton compact text={`${item.title}\n${item.body}`} />
                </div>
                <pre className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 text-sm">{item.body}</pre>
                <p>重写后评分：{item.score.total} / 100</p>
                {onApply ? <Button size="small" onClick={() => onApply(item.body)}>用这一版替换当前正文</Button> : null}
              </div>
            ),
          }))}
        />
      ) : null}
    </section>
  );
}
