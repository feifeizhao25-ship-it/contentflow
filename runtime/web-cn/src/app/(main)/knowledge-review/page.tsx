'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Empty, Input, Result, Skeleton, Tag } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

/**
 * 知识自动更新的审核工作台（第3轮与调研报告建议）。
 * 只有邮箱在 KNOWLEDGE_REVIEWER_EMAILS 里的登录用户能看到数据（接口侧 KnowledgeReviewerGuard 拦截，未配置时一律拒绝）。
 * 不在导航里出现；审核人姓名由审核人自己填写，系统不预填。候选内容在通过前一律「待审核」、对用户不可见。
 */
interface Candidate {
  id: string; title: string; url: string; kind: string; target_record: string | null; fetched_at: string;
  excerpt: string; injection: string[];
  eval: { before_pass_rate: number; after_pass_rate: number; decision: 'keep' | 'reject'; why: string };
  review_status: string; reviewed_by: string | null; reviewed_at: string | null; review_note: string | null;
}

function fmt(iso: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) + '（北京时间）';
}

export default function KnowledgeReviewPage() {
  const [state, setState] = useState<'loading' | 'denied' | 'ready'>('loading');
  const [enabled, setEnabled] = useState(false);
  const [items, setItems] = useState<Candidate[]>([]);
  const [history, setHistory] = useState<Candidate[]>([]);
  const [reviewer, setReviewer] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const access = await apiClient.get<{ reviewer: boolean; refresh_enabled: boolean }>('/ai/knowledge-refresh/access', { redirectOn401: true });
      setEnabled(Boolean(access?.refresh_enabled));
      const [c, h] = await Promise.all([
        apiClient.get<Candidate[]>('/ai/knowledge-refresh/candidates'),
        apiClient.get<Candidate[]>('/ai/knowledge-refresh/history'),
      ]);
      setItems(Array.isArray(c) ? c : []);
      setHistory(Array.isArray(h) ? h : []);
      setState('ready');
    } catch {
      setState('denied');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (id: string, kind: 'approve' | 'reject') => {
    if (reviewer.trim().length < 2) { message.warning('请先填写你的姓名（审核记录会保存姓名和时间）'); return; }
    setBusy(id + kind);
    try {
      await apiClient.post('/ai/knowledge-refresh/candidates/' + encodeURIComponent(id) + '/' + kind, { reviewer: reviewer.trim(), note: notes[id] || '' });
      message.success(kind === 'approve' ? '已通过，资料将按审核结果更新' : '已驳回');
      await load();
    } catch (e) {
      message.error(safeErrorText(e, '操作没有成功，请稍后再试'));
    } finally {
      setBusy(null);
    }
  };

  if (state === 'loading') return <div className="max-w-5xl mx-auto px-4 py-6"><Skeleton active /></div>;
  if (state === 'denied') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10" data-testid="knowledge-review-denied">
        <Result status="403" title="没有访问权限" subTitle="这个页面只对指定的资料审核人开放。如需开通，请联系管理员把你的邮箱加入审核人名单。" />
      </div>
    );
  }
  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6" data-testid="knowledge-review">
      <div className="bg-white/90 border border-zinc-200 rounded-[28px] p-6 shadow-sm">
        <h1 className="text-2xl font-serif text-zinc-900">资料自动更新 · 审核台</h1>
        <p className="text-sm text-zinc-700 mt-2">定时抓取官方来源后生成候选，自动评测通过后进入这里。只有你通过的条目才会更新资料库；未审核前对用户不可见。</p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Tag color={enabled ? 'green' : 'default'}>{enabled ? '定时更新已开启' : '定时更新未开启（默认关闭）'}</Tag>
          <span className="text-zinc-600">审核人姓名：</span>
          <Input aria-label="审核人姓名" style={{ maxWidth: 220 }} value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="填写你本人的姓名" />
        </div>
      </div>

      <Card className="rounded-[24px] border-none" title={'待审核（' + items.length + '）'}>
        {items.length === 0 ? (
          <Empty description={enabled ? '目前没有待审核的候选' : '定时更新未开启，暂时不会产生候选'} />
        ) : items.map((c) => (
          <div key={c.id} className="border-b border-zinc-100 py-4 space-y-2" data-testid="knowledge-candidate">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-zinc-900">{c.title}</span>
              <Tag>{c.kind}</Tag>
              <Tag color={c.eval.decision === 'keep' ? 'green' : 'red'}>评测：{c.eval.decision === 'keep' ? '未退步' : '退步或疑似注入'}</Tag>
              {c.injection.length > 0 && <Tag color="red">疑似注入：{c.injection.join('、')}</Tag>}
            </div>
            <div className="text-xs text-zinc-600">来源：<a href={c.url} target="_blank" rel="noreferrer noopener" className="text-indigo-600 break-all">{c.url}</a> · 抓取时间 {fmt(c.fetched_at)} · 对应条目 {c.target_record || '（仅登记）'}</div>
            <div className="text-xs text-zinc-600">检索评测通过率：{(c.eval.before_pass_rate * 100).toFixed(0)}% → {(c.eval.after_pass_rate * 100).toFixed(0)}%。{c.eval.why}</div>
            <pre className="whitespace-pre-wrap text-sm bg-zinc-50 rounded-lg p-3 max-h-80 overflow-auto">{c.excerpt}</pre>
            <Input.TextArea aria-label="审核备注" autoSize={{ minRows: 1, maxRows: 4 }} value={notes[c.id] || ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} placeholder="备注（可选）：核对了哪些条款、与原文是否一致" />
            <div className="flex gap-2">
              <Button type="primary" disabled={c.eval.decision !== 'keep'} loading={busy === c.id + 'approve'} onClick={() => act(c.id, 'approve')}>通过</Button>
              <Button danger loading={busy === c.id + 'reject'} onClick={() => act(c.id, 'reject')}>驳回</Button>
            </div>
          </div>
        ))}
      </Card>

      <Card className="rounded-[24px] border-none" title="审核记录">
        {history.length === 0 ? <Empty description="还没有审核记录" /> : history.map((c) => (
          <div key={c.id} className="py-2 text-sm text-zinc-700 border-b border-zinc-100">
            <Tag color={c.review_status === '已通过' ? 'green' : 'default'}>{c.review_status}</Tag>{c.title} · {c.reviewed_by || '—'} · {fmt(c.reviewed_at)}{c.review_note ? ' · ' + c.review_note : ''}
          </div>
        ))}
      </Card>
    </div>
  );
}
