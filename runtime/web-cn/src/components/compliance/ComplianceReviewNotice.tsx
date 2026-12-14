'use client';

import React, { useEffect, useState } from 'react';
import { Drawer } from 'antd';
import { apiClient } from '@/lib/api-client';
import { fetchCurrentUser } from '@/lib/session';

const CJK = /[㐀-鿿]/;
const DISMISS_KEY = 'cf-compliance-notice-collapsed';
const HEADLINE = '合规规则资料需要人工复核';

const STATE_TEXT: Record<string, string> = {
  unreviewed: '尚未人工审核',
  stale: '已超过核对期限',
  invalid: '字段无法读取',
  due_soon: '即将到期',
  current: '已核对',
};

type SourceRow = { name: string; lastCheckedAt?: string | null; state?: string; sourceUrl?: string | null; publishedAt?: string | null };

type NoticeModel = {
  admin: boolean;
  text: string;
  version: string;
  sources: SourceRow[];
  pendingCount: number;
  expired: boolean;
};

function safeHttps(value: string | null | undefined): string | null {
  if (!value || !/^https:\/\//i.test(value)) return null;
  return value;
}

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed() {
  try {
    sessionStorage.setItem(DISMISS_KEY, '1');
  } catch {
    /* 隐私模式写不进会话存储时，这次关闭仍然生效 */
  }
}

/**
 * 创作、发布、内容页顶部只留一行状态徽标。完整清单在抽屉里。
 * 同一会话内收起后不再自动展开；规则过期或命中高风险时才自动打开。
 * 状态来自 GET /ai/compliance-sources/status；读取失败时不显示（不猜）。
 */
export function ComplianceReviewNotice({ className, highRisk = false }: { className?: string; highRisk?: boolean }) {
  const [model, setModel] = useState<NoticeModel | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiClient.get<any>('/ai/compliance-sources/status'),
      fetchCurrentUser(),
    ]).then(([res, session]) => {
      const data = res?.data ?? res;
      if (cancelled || !data?.needsReview) return;
      const role = session?.profile?.role;
      const admin = role === 'owner' || role === 'admin';
      const adminText = typeof data.notice === 'string' && CJK.test(data.notice) ? data.notice : `${HEADLINE}。AI 生成仍然可用。`;
      const userText = typeof data.userNotice === 'string' && CJK.test(data.userNotice)
        ? data.userNotice
        : '今天的合规检查会更保守，发布前需要你自行确认。这不是法律意见。';
      const sources = Array.isArray(data.sources) ? data.sources.filter((item: unknown) => item && typeof item === 'object') as SourceRow[] : [];
      const pendingCount = sources.filter((source) => source.state === 'stale' || source.state === 'invalid' || source.state === 'unreviewed').length;
      const expired = sources.some((source) => source.state === 'stale' || source.state === 'invalid');
      setModel({
        admin,
        text: admin ? adminText : userText,
        version: typeof data.ruleSetVersion === 'string' ? data.ruleSetVersion : '',
        sources,
        pendingCount,
        expired,
      });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!model) return;
    if (!readDismissed() && (model.expired || highRisk)) setOpen(true);
  }, [model, highRisk]);

  if (!model) return null;
  const countLabel = model.pendingCount > 0 ? `规则资料：待人工复核 · ${model.pendingCount} 条` : '规则资料：待人工复核';
  const remind = model.expired || highRisk;
  const close = () => {
    setOpen(false);
    writeDismissed();
  };
  return (
    <div className={className}>
      <button
        type="button"
        className="inline-flex max-w-full items-center rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-left text-sm text-amber-950"
        aria-expanded={open}
        aria-controls="compliance-review-drawer"
        onClick={() => setOpen(true)}
      >
        {countLabel}{remind ? ' · 需查看' : ''}
      </button>
      <Drawer
        title={<span id="compliance-review-drawer-title">规则资料清单</span>}
        aria-labelledby="compliance-review-drawer-title"
        aria-label="规则资料清单"
        open={open}
        onClose={close}
        placement="right"
        width={480}
        destroyOnHidden
        styles={{ wrapper: { maxWidth: '100vw' } }}
      >
        <div id="compliance-review-drawer" role="region" aria-label="规则资料清单" className="space-y-3 text-sm text-zinc-800">
          {model.admin ? (
            <p className="m-0">
              <span>{HEADLINE}</span>
              {model.text.startsWith(HEADLINE) ? model.text.slice(HEADLINE.length) : null}
            </p>
          ) : null}
          {model.admin && !model.text.startsWith(HEADLINE) ? <p className="m-0">{model.text}</p> : null}
          {!model.admin ? <p className="m-0">{model.text}</p> : null}
          {model.admin && model.version ? <p className="m-0">规则版本：{model.version}</p> : null}
          {model.admin && model.sources.length > 0 ? (
            <ul className="mb-0 pl-4">
              {model.sources.map((source) => {
                const href = safeHttps(source.sourceUrl);
                return (
                  <li key={`${source.name}-${source.lastCheckedAt ?? ''}`}>
                    {source.name}
                    {' · '}
                    {STATE_TEXT[source.state ?? ''] ?? '状态未知'}
                    {source.publishedAt ? ` · 生效日期 ${source.publishedAt.slice(0, 10)}` : ''}
                    {source.lastCheckedAt ? ` · 核对日期 ${source.lastCheckedAt.slice(0, 10)}` : ' · 还没有核对日期'}
                    {href ? <> · <a href={href} target="_blank" rel="noreferrer">出处</a></> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </Drawer>
    </div>
  );
}
