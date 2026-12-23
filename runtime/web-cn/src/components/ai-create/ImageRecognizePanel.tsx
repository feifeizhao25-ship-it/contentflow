'use client';

import { useEffect, useState } from 'react';
import { Button, Input } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import {
  checkRecognizeImageFile,
  fileToBase64,
  parseImageRecognizeResult,
  recognizeImageMime,
  type ImageRecognizeResult,
} from '@/lib/image-recognize';
import { ImageRecognizeResultCard } from '@/components/ai-create/ImageRecognizeResultCard';

export function ImageRecognizePanel({ onUseTopic }: { onUseTopic?: (topic: string) => void }) {
  const [hint, setHint] = useState('');
  const [status, setStatus] = useState('可选择一张图片，识别画面并给出可写主题。');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImageRecognizeResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiClient.get<{ notice?: string }>('/ai/recognize-image/status').then((payload) => {
      const notice = String(payload?.notice ?? '').trim();
      if (!cancelled && notice) setStatus(notice);
    }).catch((error) => {
      if (!cancelled) setStatus(safeErrorText(error, '暂时无法确认图片识别是否开通'));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const recognize = async (file: File) => {
    const check = checkRecognizeImageFile(file);
    if (!check.ok) {
      setStatus(check.message);
      return;
    }
    setBusy(true);
    setResult(null);
    setStatus('正在识别图片');
    try {
      const payload = await apiClient.post('/ai/recognize-image', {
        imageBase64: await fileToBase64(file),
        mimeType: recognizeImageMime(file),
        hint: hint.trim(),
      });
      const next = parseImageRecognizeResult(payload);
      setResult(next);
      setStatus(next.notice);
    } catch (error) {
      setStatus(safeErrorText(error, '图片识别没有成功，请稍后重试'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-zinc-200 p-3 text-sm" data-testid="image-recognize-panel">
      <h3 className="font-bold">拍照识别 / 图片识别</h3>
      <p className="mt-1 text-xs text-zinc-500">
        选择图片后，会识别画面内容。费用达到今日上限，或内容审核未通过、审核暂时不可用时，不会调用识别模型。
      </p>
      <p className="mt-2 text-xs text-zinc-700" data-testid="recognize-status">{status}</p>
      <Input
        className="mt-2"
        aria-label="补充说明，可不填"
        placeholder="补充说明，可不填"
        value={hint}
        onChange={(event) => setHint(event.target.value)}
      />
      <label className="mt-3 inline-flex cursor-pointer items-center rounded-md border border-zinc-300 px-3 py-1.5 text-sm">
        {busy ? '正在识别图片' : '选择图片识别'}
        <input
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          aria-label="选择图片识别"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void recognize(file);
          }}
        />
      </label>
      {result?.summary ? <ImageRecognizeResultCard result={result} /> : null}
      {result?.summary && onUseTopic ? (
        <Button
          className="mt-3"
          onClick={() => onUseTopic(result.topics[0] || result.summary)}
        >
          填入主题
        </Button>
      ) : null}
    </section>
  );
}
