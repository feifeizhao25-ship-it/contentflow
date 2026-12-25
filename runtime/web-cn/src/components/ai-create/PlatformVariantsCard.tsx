'use client';

/**
 * 内容包 · 多平台适配版（开发文档 PRODUCT_DEV_DOC_v3 §2.1「适配：根据各平台自动调整格式」）。
 *
 * 2026-12-11 实测发现：创作工作室可以多选平台，但生成只用第一个平台，后端已有的
 * POST /content-pack/generate（10 个标题 + 正文 + 逐平台适配版本）在网页上没有入口。
 * 这里按所选平台一次生成，每个平台一张卡：标题、正文、话题标签、字数和平台规则版本，并可朗读。
 */
import React, { useState } from 'react';
import { Button, Card, Tabs, Tag, Alert } from 'antd';
import { Layers } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { SpeakButton, stopSpeech } from '@/components/voice/VoiceControls';

import { parsePlatformVariants, platformNameZh, type PlatformVariantView } from '@/lib/platform-variants';
import { titleLimitNote } from '@/lib/title-limit';

export function PlatformVariantsCard({ topic, platforms, disabled }: { topic: string; platforms: string[]; disabled?: boolean }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ titles: string[]; variants: PlatformVariantView[] } | null>(null);

  const run = async () => {
    setError('');
    if (!topic.trim()) { setError('请先填写主题'); return; }
    setLoading(true);
    try {
      const res = await apiClient.post('/content-pack/generate', { topic, platforms: platforms.length ? platforms : ['xhs'], count: 10 });
      const parsed = parsePlatformVariants(res);
      if (!parsed.variants.length) throw new Error('没有收到平台适配版本，请重试');
      setResult(parsed);
    } catch (e) {
      setError(safeErrorText(e, '多平台适配版生成失败，请稍后重试'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="rounded-[24px] border-none mt-6" data-testid="platform-variants">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="font-semibold flex items-center gap-2"><Layers className="w-4 h-4" aria-hidden />多平台适配版（内容包）</div>
          <p className="text-xs text-zinc-700 mt-1">按你选的 {platforms.length || 1} 个平台各出一版：标题、正文、话题标签按平台字数和格式调整。所有平台仍需人工确认发布。</p>
        </div>
        <Button type="primary" ghost loading={loading} disabled={disabled} onClick={run}>生成多平台适配版</Button>
      </div>
      {error && <Alert className="mt-4" type="error" showIcon message={error} />}
      {result && (
        <>
          {result.titles.length > 0 && (
            <div className="mt-4 text-sm">
              <div className="font-medium mb-1">标题候选（{result.titles.length} 个）</div>
              <ol className="list-decimal pl-5 space-y-0.5">{result.titles.map((t) => <li key={t}>{t}{result.variants.some((item) => item.platform === 'xhs') && titleLimitNote(t, 'xhs') ? `（${titleLimitNote(t, 'xhs')}）` : ''}</li>)}</ol>
            </div>
          )}
          <Tabs
            className="mt-4"
            onChange={() => stopSpeech()}
            items={result.variants.map((v) => ({
              key: v.platform,
              label: platformNameZh(v.platform),
              children: (
                <div className="space-y-2 text-sm" data-testid={`variant-${v.platform}`}>
                  {v.coverImage ? (
                    <figure className="m-0">
                      <img src={v.coverImage} alt={`${platformNameZh(v.platform)}配图`} className="w-full max-h-72 rounded-lg object-cover bg-zinc-100" style={v.aspectRatio.includes(':') ? { aspectRatio: v.aspectRatio.replace(':', ' / ') } : undefined} />
                      {v.aiGeneratedLabel ? <figcaption className="mt-1 text-xs text-zinc-600">{v.aiGeneratedLabel}</figcaption> : null}
                    </figure>
                  ) : null}
                  {v.title && <div className="font-semibold">{v.title}{titleLimitNote(v.title, v.platform) ? <span className="ml-2 text-xs font-normal text-red-700">{titleLimitNote(v.title, v.platform)}</span> : null}</div>}
                  <div className="whitespace-pre-wrap break-words bg-zinc-50 rounded-lg p-3">{v.body}</div>
                  <div className="flex flex-wrap gap-1">{v.hashtags.map((h) => <Tag key={h}>{h}</Tag>)}</div>
                  <div className="text-xs text-zinc-700">字数 {v.char_count}{v.rule_version ? ` · 平台规则版本 ${v.rule_version}` : ''}</div>
                  {v.notes.length > 0 && <ul className="text-xs text-zinc-700 list-disc pl-5">{v.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
                  <div className="flex justify-end"><SpeakButton compact text={`${v.title}\n${v.body}`} /></div>
                </div>
              ),
            }))}
          />
        </>
      )}
    </Card>
  );
}
