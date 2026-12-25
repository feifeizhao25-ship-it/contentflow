'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Button, Input } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { countVariantSignals, highlightTerms, textDiff } from '@/lib/variant-board';
import { titleCharCount, titleLimitFor } from '@/lib/title-limit';
import { stripMarkdownStars } from '@/lib/formula-preview';
import { randomUuid } from '@/lib/random-uuid';
import { SpeakButton } from '@/components/voice/VoiceControls';

interface VariantCard {
  platform: string;
  title: string;
  body: string;
  baseline: string;
  hashtags: string[];
  char_count: number;
  max_chars: number;
  max_title: number;
  rule_version: string;
  notes: string[];
  hits: number;
  coverImage: string;
  aspectRatio: string;
  aiGeneratedLabel: string;
}

const PLATFORM_NAME: Record<string, string> = { xhs: '小红书', douyin: '抖音', weixin: '视频号', wechat_mp: '公众号', weibo: '微博', bilibili: 'B站', zhihu: '知乎' };

const TONES = [
  { id: 'colloquial', label: '更口语' },
  { id: 'professional', label: '更专业' },
  { id: 'shorter', label: '更短' },
] as const;

export function VariantBoard({ topic, platforms, script, title = '', personaId, bannedTerms = [] }: {
  topic: string;
  platforms: string[];
  script: string;
  title?: string;
  personaId?: string;
  bannedTerms?: string[];
}) {
  const [cards, setCards] = useState<VariantCard[]>([]);
  const [busy, setBusy] = useState('');
  const names = useMemo(() => platforms, [platforms]);

  const bodies = cards.map((card) => card.body).join('\u0001');
  useEffect(() => {
    if (!cards.length) return;
    const timer = window.setTimeout(() => {
      void Promise.all(cards.map(async (card) => {
        try {
          const res = await apiClient.post<any>('/ai/compliance/check', { text: card.body, automatic: true });
          return { platform: card.platform, hits: Number(res?.hitCounts?.total ?? (Array.isArray(res?.hits) ? res.hits.length : 0)) };
        } catch {
          return { platform: card.platform, hits: card.hits };
        }
      })).then((updates) => {
        setCards((current) => current.map((item) => {
          const next = updates.find((row) => row.platform === item.platform);
          return next && next.hits !== item.hits ? { ...item, hits: next.hits } : item;
        }));
      });
    }, 500);
    return () => window.clearTimeout(timer);
    // 只在正文变化时复检，避免命中数写回后再触发一轮请求。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodies]);

  const load = async () => {
    if (!script.trim()) { message.info('请先准备正文'); return; }
    setBusy('adapt');
    try {
      const res = await apiClient.post<any>('/content-pack/adapt', { body: script, platforms: names, topic, title, personaId });
      const variants = Array.isArray(res?.variants) ? res.variants : [];
      setCards(variants.map((item: any) => ({
        platform: String(item.platform),
        title: stripMarkdownStars(String(item.title ?? title ?? '')),
        body: stripMarkdownStars(String(item.body ?? '')),
        baseline: stripMarkdownStars(String(item.body ?? '')),
        hashtags: Array.isArray(item.hashtags) ? item.hashtags.map(String) : [],
        char_count: Number(item.char_count) || String(item.body ?? '').length,
        max_chars: Number(item.max_chars) || 0,
        max_title: Number(item.max_title) || titleLimitFor(String(item.platform)),
        rule_version: String(item.rule_version ?? ''),
        notes: Array.isArray(item.notes) ? item.notes.map(String) : [],
        hits: 0,
        coverImage: typeof item.cover_image === 'string' ? item.cover_image : '',
        aspectRatio: typeof item.aspect_ratio === 'string' ? item.aspect_ratio : '',
        aiGeneratedLabel: typeof item.ai_generated_label === 'string' ? item.ai_generated_label : '',
      })));
    } catch (error) {
      message.error(safeErrorText(error, '平台版本没有生成'));
    } finally {
      setBusy('');
    }
  };

  const regenerate = async (platform: string, tone?: string) => {
    const card = cards.find((item) => item.platform === platform);
    if (!card) return;
    setBusy(platform + (tone || ''));
    try {
      const res = await apiClient.post<any>('/content-pack/regenerate-platform', {
        body: card.body, platform, topic, tone, personaId, requestId: randomUuid(),
      });
      const next = stripMarkdownStars(String(res?.variant?.body ?? ''));
      if (!next) throw new Error('empty');
      setCards((current) => current.map((item) => item.platform === platform ? { ...item, body: next, hashtags: res.variant.hashtags ?? item.hashtags, char_count: next.length, rule_version: res.variant.rule_version || item.rule_version, notes: res.variant.notes || item.notes } : item));
      if (res?.notice === '待配置') message.info('模型待配置，已按本产品规则改写，本次未扣额度');
      else if (typeof res?.chargedTokens === 'number') message.success(`已重写，本次计入 ${res.chargedTokens} 令牌`);
    } catch (error) {
      message.error(safeErrorText(error, '重写失败'));
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="space-y-3" data-testid="variant-board">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-base font-semibold">一稿多改</h3>
        <Button onClick={() => void load()} loading={busy === 'adapt'}>生成各平台版本</Button>
      </div>
      {cards.length === 0 ? <p className="text-sm text-zinc-500">选择平台并生成后，在这里并排修改。</p> : (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {cards.map((card) => {
            const signals = countVariantSignals(card.body);
            const parts = highlightTerms(card.body, bannedTerms);
            const diff = textDiff(script, card.body);
            const titleCount = titleCharCount(card.title);
            const titleLimit = card.max_title || titleLimitFor(card.platform);
            const titleOver = titleLimit > 0 && titleCount > titleLimit;
            return (
              <article key={card.platform} className="w-72 shrink-0 rounded-2xl border border-zinc-200 bg-white p-3" data-testid={`variant-card-${card.platform}`}>
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <h4 className="m-0 min-w-0 flex-1 break-words text-sm font-bold">{PLATFORM_NAME[card.platform] || '平台'}</h4>
                  <SpeakButton compact text={`${card.title}\n${card.body}`} />
                </div>
                {card.coverImage ? (
                  <figure className="mt-2 mb-0">
                    <img src={card.coverImage} alt={`${PLATFORM_NAME[card.platform] || '平台'}配图`} className="w-full max-h-48 rounded-lg object-cover bg-zinc-100" style={card.aspectRatio.includes(':') ? { aspectRatio: card.aspectRatio.replace(':', ' / ') } : undefined} />
                    {card.aiGeneratedLabel ? <figcaption className="mt-1 text-xs text-zinc-500">{card.aiGeneratedLabel}</figcaption> : null}
                  </figure>
                ) : null}
                <Input className="mt-2" aria-label={`${PLATFORM_NAME[card.platform] || '平台'}标题`} value={card.title} onChange={(e) => setCards((current) => current.map((item) => item.platform === card.platform ? { ...item, title: e.target.value } : item))} />
                {titleLimit > 0 && <p data-testid={`title-count-${card.platform}`} className={titleOver ? 'mt-1 text-xs text-red-700' : 'mt-1 text-xs text-zinc-600'}>标题 {titleCount} / {titleLimit}{titleOver ? '，超出上限' : ''}</p>}
                <Input.TextArea className="mt-2" rows={8} value={stripMarkdownStars(card.body)} onChange={(e) => setCards((current) => current.map((item) => item.platform === card.platform ? { ...item, body: stripMarkdownStars(e.target.value) } : item))} />
                <p className="mt-2 text-xs text-zinc-600">字数 {signals.charCount}{card.max_chars ? ` / ${card.max_chars}` : ''} · 话题 {signals.hashtagCount} · 合规命中 {card.hits} · 标识 {signals.labelKept ? '保留' : '未保留'}</p>
                <p className="text-xs text-zinc-500">规则版本 {card.rule_version || '未返回'} · 非平台官方规则</p>
                {parts.some((part) => part.hit) && <p className="mt-1 text-sm">{parts.map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}</p>}
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs leading-5">
                  <div>
                    <p className="font-medium">原文</p>
                    <p className="whitespace-pre-wrap">{script}</p>
                  </div>
                  <div>
                    <p className="font-medium">这一版</p>
                    <p className="whitespace-pre-wrap">{diff.map((part, index) => part.kind === 'del' ? <del key={index}>{part.text}</del> : part.kind === 'add' ? <ins key={index}>{part.text}</ins> : <span key={index}>{part.text}</span>)}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button size="small" loading={busy === card.platform} onClick={() => void regenerate(card.platform)}>重新生成</Button>
                  {TONES.map((tone) => <Button key={tone.id} size="small" onClick={() => void regenerate(card.platform, tone.id)}>{tone.label}</Button>)}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
