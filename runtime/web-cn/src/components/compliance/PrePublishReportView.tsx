'use client';

import React, { useState } from 'react';
import { Button } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

export interface PrePublishReportItem {
  id: string;
  category: string;
  status: string;
  title: string;
  reason: string;
  suggestion: string;
}

export interface PrePublishReport {
  title: string;
  overall: string;
  disclaimer: string;
  items: PrePublishReportItem[];
}

export function PrePublishReportView({
  text,
  title,
  platform,
  onRewrite,
}: {
  text: string;
  title?: string;
  platform?: string;
  onRewrite?: (next: string) => void;
}) {
  const [report, setReport] = useState<PrePublishReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setError('');
    if (!text.trim()) { setError('请先提供要体检的正文'); return; }
    setBusy(true);
    try {
      const result = await apiClient.post<PrePublishReport>('/publish/pre-publish-report', { text, title, platform: platform || 'xhs' });
      setReport(result);
    } catch (err) {
      setError(safeErrorText(err, '体检报告暂时无法生成'));
    } finally {
      setBusy(false);
    }
  };

  const applySuggestion = async (item: PrePublishReportItem) => {
    if (!onRewrite) return;
    if (item.id === 'ai-generated-label' && !/AI\s*生成|人工智能生成/.test(text)) {
      onRewrite(`【本内容由 AI 生成】\n${text}`.trim());
      return;
    }
    onRewrite(text);
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm" data-testid="pre-publish-report">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">发布前体检报告</h3>
        <Button disabled={busy} onClick={() => void run()}>生成体检报告</Button>
      </div>
      <p className="mt-1 text-zinc-600">逐项检查合规风险词、极限词、人工智能生成标识和平台基础规则。高风险违法内容仍会直接拦截。所有平台都要人工确认后发布。</p>
      {error ? <p className="mt-2 text-amber-800" role="alert">{error}</p> : null}
      {report ? (
        <div className="mt-3 space-y-2">
          <p className="font-medium">总体结果：{report.overall}</p>
          <p className="text-zinc-600">{report.disclaimer}</p>
          {report.items.map((item) => (
            <article key={item.id} className="rounded-lg border border-zinc-200 p-3">
              <p className="font-medium">{item.category} · {item.status} · {item.title}</p>
              <p className="mt-1">原因：{item.reason}</p>
              <p className="mt-1">改写建议：{item.suggestion}</p>
              {onRewrite && item.status !== '通过' ? (
                <Button className="mt-2" size="small" onClick={() => void applySuggestion(item)}>按建议处理这一条</Button>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
