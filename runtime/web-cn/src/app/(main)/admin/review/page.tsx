'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Empty, Input, Radio, Result, Skeleton, Tag } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient, FriendlyApiError } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import {
  filterReviewItems,
  formatReviewDate,
  reviewSubmitError,
  type AdminStatusLabel,
  type CatalogKind,
  type StatusFilter,
} from '@/lib/catalog-review';
import { safeHref } from '@/lib/rule-library';

interface ReviewSource {
  label: string;
  url: string | null;
}

interface ReviewLog {
  reviewer_name: string;
  decision_label: string;
  note: string | null;
  created_at: string;
}

interface ReviewItem {
  kind: CatalogKind;
  id: string;
  title: string;
  summary: string;
  body: string;
  sources: ReviewSource[];
  status_label: AdminStatusLabel;
  reviewer_name: string | null;
  reviewed_at: string | null;
  note: string | null;
  history: ReviewLog[];
}

interface ReviewList {
  skills: ReviewItem[];
  rules: ReviewItem[];
  counts: { skills: number; rules: number; pending: number; approved: number; changes_requested: number };
}

const KIND_OPTIONS: { value: CatalogKind; label: string }[] = [
  { value: 'skill', label: '技能（13项）' },
  { value: 'rule', label: '合规规则（13项）' },
];

const STATUS_OPTIONS: StatusFilter[] = ['全部', '待审核', '已通过', '需修改'];

const STATUS_COLOR: Record<AdminStatusLabel, string> = {
  待审核: 'gold',
  已通过: 'green',
  需修改: 'orange',
};

function itemKey(item: { kind: string; id: string }) {
  return `${item.kind}:${item.id}`;
}

export default function CatalogReviewPage() {
  const [state, setState] = useState<'loading' | 'denied' | 'error' | 'ready'>('loading');
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [kind, setKind] = useState<CatalogKind>('skill');
  const [status, setStatus] = useState<StatusFilter>('全部');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiClient.get<ReviewList>('/admin/catalog-reviews');
      const skills = Array.isArray(data?.skills) ? data.skills.map((item) => ({ ...item, kind: 'skill' as const })) : [];
      const rules = Array.isArray(data?.rules) ? data.rules.map((item) => ({ ...item, kind: 'rule' as const })) : [];
      setItems([...skills, ...rules]);
      setState('ready');
    } catch (error) {
      setState(error instanceof FriendlyApiError && error.status === 403 ? 'denied' : 'error');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => filterReviewItems(items, kind, status), [items, kind, status]);
  const kindCount = items.filter((item) => item.kind === kind).length;

  const submit = async (item: ReviewItem) => {
    const key = itemKey(item);
    const error = reviewSubmitError({ reviewerName: names[key] ?? '', decision: decisions[key] ?? '' });
    if (error) {
      message.warning(error);
      return;
    }
    setBusy(key);
    try {
      await apiClient.patch(`/admin/catalog-reviews/${item.kind}/${encodeURIComponent(item.id)}`, {
        reviewer_name: (names[key] ?? '').trim(),
        decision: decisions[key],
        note: (notes[key] ?? '').trim(),
      });
      message.success('审核已保存');
      setNames((current) => ({ ...current, [key]: '' }));
      setDecisions((current) => ({ ...current, [key]: '' }));
      setNotes((current) => ({ ...current, [key]: '' }));
      await load();
    } catch (error) {
      message.error(safeErrorText(error, '审核没有保存，请稍后再试'));
    } finally {
      setBusy(null);
    }
  };

  if (state === 'loading') return <div className="max-w-5xl mx-auto px-4 py-6"><Skeleton active /></div>;
  if (state === 'denied') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10" data-testid="catalog-review-denied">
        <Result status="403" title="没有访问权限" subTitle="技能与规则的人工审核只对工作区所有者和管理员开放。" />
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10" data-testid="catalog-review-error">
        <Result status="warning" title="审核列表暂时没有加载成功" subTitle="未读到的条目不会显示为已通过。请稍后再试。" extra={<Button onClick={() => { setState('loading'); void load(); }}>重新加载</Button>} />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5" data-testid="catalog-review">
      <div className="bg-white border border-zinc-200 rounded-3xl p-6 shadow-sm">
        <h1 className="text-2xl font-semibold text-zinc-900">技能与规则人工审核</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          这里核对国内版技能和合规规则的原文与来源。复核人姓名必须由你本人填写，系统不会预填，也不会把待审核批量改成已通过。
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="审核对象">
          {KIND_OPTIONS.map((option) => (
            <Button key={option.value} type={kind === option.value ? 'primary' : 'default'} aria-pressed={kind === option.value} onClick={() => setKind(option.value)}>
              {option.label}
            </Button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="审核状态">
          {STATUS_OPTIONS.map((option) => (
            <Tag.CheckableTag key={option} checked={status === option} onChange={() => setStatus(option)}>
              {option}
            </Tag.CheckableTag>
          ))}
        </div>
        <p className="mt-3 text-sm text-zinc-500">当前分类 {kindCount} 项，筛出 {shown.length} 项。未人工通过的条目保持待审核。</p>
      </div>

      {shown.length === 0 ? <Empty description="这个筛选条件下没有条目" /> : shown.map((item) => {
        const key = itemKey(item);
        const expanded = !!open[key];
        return (
          <Card key={key} className="rounded-3xl" data-testid="catalog-review-item">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-zinc-900">{item.title}</h2>
              <Tag color={STATUS_COLOR[item.status_label] || 'default'}>{item.status_label}</Tag>
            </div>
            <p className="mt-2 text-sm leading-6 text-zinc-600">{item.summary}</p>
            <p className="mt-2 text-xs text-zinc-500">
              最近一次复核人：{item.reviewer_name || '尚未填写'}
              {item.reviewed_at ? ` · 复核时间 ${formatReviewDate(item.reviewed_at)}` : ''}
              {item.note ? ` · ${item.note}` : ''}
            </p>
            <Button className="mt-3" onClick={() => setOpen((current) => ({ ...current, [key]: !expanded }))}>
              {expanded ? '收起全文' : '查看全文'}
            </Button>
            {expanded && (
              <div className="mt-4 space-y-4">
                <pre className="whitespace-pre-wrap break-words rounded-2xl bg-zinc-50 p-4 text-sm leading-6 text-zinc-800">{item.body}</pre>
                <div>
                  <p className="text-sm font-medium text-zinc-800">权威来源</p>
                  <ul className="mt-2 space-y-2 text-sm leading-6 text-zinc-700">
                    {item.sources.map((source, index) => {
                      const href = source.url ? safeHref(source.url) : null;
                      return (
                        <li key={`${source.label}-${index}`}>
                          {source.label}
                          {href ? <> · <a href={href} target="_blank" rel="noopener noreferrer">打开来源</a></> : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
                <div className="rounded-2xl border border-zinc-200 p-4 space-y-3">
                  <p className="text-sm font-medium text-zinc-800">人工审核</p>
                  <Input
                    aria-label="复核人姓名"
                    autoComplete="off"
                    placeholder="请填写真实复核人姓名"
                    value={names[key] ?? ''}
                    onChange={(event) => setNames((current) => ({ ...current, [key]: event.target.value }))}
                  />
                  <Radio.Group
                    aria-label="审核结论"
                    value={decisions[key] || undefined}
                    onChange={(event) => setDecisions((current) => ({ ...current, [key]: event.target.value }))}
                  >
                    <Radio value="通过">通过</Radio>
                    <Radio value="退回修改">退回修改</Radio>
                  </Radio.Group>
                  <Input.TextArea
                    aria-label="审核意见"
                    autoSize={{ minRows: 2, maxRows: 6 }}
                    placeholder="审核意见（可选）：对照了哪一处原文、需要改什么"
                    value={notes[key] ?? ''}
                    onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))}
                  />
                  <Button type="primary" loading={busy === key} onClick={() => void submit(item)}>提交审核</Button>
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-800">历史审核记录</p>
                  {item.history.length === 0 ? <p className="mt-2 text-sm text-zinc-500">还没有人工审核记录</p> : (
                    <ul className="mt-2 space-y-2 text-sm leading-6 text-zinc-700">
                      {item.history.map((log, index) => (
                        <li key={`${log.created_at}-${index}`}>
                          {log.decision_label} · {log.reviewer_name} · {formatReviewDate(log.created_at)}
                          {log.note ? ` · ${log.note}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
