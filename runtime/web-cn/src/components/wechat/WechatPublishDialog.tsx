'use client';

import React, { useEffect, useState } from 'react';
import { Button, Modal, Select } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import {
  wechatConnectionNotice,
  wechatDraftRequest,
  wechatPublishRequest,
  wechatStatusText,
  type WechatConnectionView,
} from '@/lib/wechat-open-ui';

export function WechatPublishDialog({
  open,
  embedded = false,
  contentId,
  onClose,
  onFinished,
}: {
  open: boolean;
  embedded?: boolean;
  contentId: string;
  onClose: () => void;
  onFinished?: (message: string) => void;
}) {
  const [view, setView] = useState<WechatConnectionView | null>(null);
  const [accountId, setAccountId] = useState<string | undefined>(undefined);
  const [mediaId, setMediaId] = useState('');
  const [statusText, setStatusText] = useState('');
  const [errorText, setErrorText] = useState('');
  const [busy, setBusy] = useState<'draft' | 'publish' | null>(null);

  useEffect(() => {
    if (!open || !contentId) return;
    let cancelled = false;
    setErrorText('');
    setStatusText('');
    setMediaId('');
    apiClient.get<WechatConnectionView>('/wechat-open/status').then((data) => {
      if (cancelled) return;
      setView(data);
      const first = data.accounts?.[0]?.id;
      setAccountId(first);
    }).catch((error) => {
      if (!cancelled) setErrorText(safeErrorText(error, '暂时无法读取已绑定的公众号'));
    });
    return () => { cancelled = true; };
  }, [open, contentId]);

  const run = async (kind: 'draft' | 'publish') => {
    if (!contentId) return;
    setBusy(kind);
    setErrorText('');
    try {
      const result = kind === 'draft'
        ? await apiClient.post<{ status?: string; mediaId?: string; message?: string }>('/wechat-open/draft', wechatDraftRequest(contentId, accountId))
        : await apiClient.post<{ status?: string; mediaId?: string; message?: string }>('/wechat-open/publish', wechatPublishRequest(contentId, accountId, mediaId || undefined));
      const text = result.message && /[\u3400-\u9fff]/.test(result.message) ? result.message : wechatStatusText(result.status);
      if (result.mediaId) setMediaId(result.mediaId);
      setStatusText(result.mediaId ? `${text}。草稿编号 ${result.mediaId}` : text);
      if (kind === 'publish') onFinished?.(text);
    } catch (error) {
      setErrorText(safeErrorText(error, kind === 'draft' ? '保存到公众号草稿箱没有成功' : '发布到公众号没有成功'));
    } finally {
      setBusy(null);
    }
  };

  const notice = wechatConnectionNotice(view);
  const accounts = view?.accounts ?? [];
  const body = (
    <div className="space-y-3">
      <p className="text-sm text-zinc-700">
        选择已绑定的公众号。可以先保存到草稿箱，确认无误后再发布。其他平台仍请复制素材后自己发布。
      </p>
      {notice ? <p className="text-sm text-amber-800" role="status">{notice}</p> : null}
      {view?.legacyReady && !accountId ? <p className="text-sm text-zinc-600">未选择已绑定公众号时，将使用服务器上已配置的单个公众号。</p> : null}
      <Select
        className="w-full"
        aria-label="选择公众号"
        placeholder="请选择已绑定的公众号"
        value={accountId}
        allowClear
        onChange={(value) => setAccountId(value)}
        options={accounts.map((account) => ({
          value: account.id,
          label: `${account.nickname || '未命名公众号'}${account.accountType ? `（${account.accountType}）` : ''}`,
        }))}
        notFoundContent="还没有绑定公众号"
      />
      {accounts.length === 0 ? <p className="text-sm text-zinc-600">还没有绑定公众号。请先到账号连接页点击「授权绑定微信公众号」。</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button loading={busy === 'draft'} disabled={busy !== null} onClick={() => void run('draft')}>
          保存到公众号草稿箱
        </Button>
        <Button type="primary" loading={busy === 'publish'} disabled={busy !== null} onClick={() => void run('publish')}>
          确认并发布到公众号
        </Button>
      </div>
      {statusText ? <p className="text-sm text-emerald-800" role="status">{statusText}</p> : null}
      {errorText ? <p className="text-sm text-red-700" role="alert">{errorText}</p> : null}
    </div>
  );

  if (embedded) {
    if (!open) return null;
    return <section className="mt-4 rounded-xl border border-zinc-200 p-3" aria-label="发布到微信公众号">{body}</section>;
  }

  return (
    <Modal
      open={open}
      title="发布到微信公众号"
      footer={null}
      onCancel={onClose}
      destroyOnClose
      style={{ maxWidth: 'calc(100vw - 32px)' }}
    >
      {body}
    </Modal>
  );
}
