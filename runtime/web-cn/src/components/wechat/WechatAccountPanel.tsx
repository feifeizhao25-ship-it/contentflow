'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import {
  wechatAuthRedirect,
  wechatConnectionNotice,
  type WechatAccountView,
  type WechatConnectionView,
} from '@/lib/wechat-open-ui';

export function WechatAccountPanel() {
  const [view, setView] = useState<WechatConnectionView | null>(null);
  const [loading, setLoading] = useState(true);
  const [binding, setBinding] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<WechatConnectionView>('/wechat-open/status');
      setView(data);
      setNotice(wechatConnectionNotice(data));
    } catch (error) {
      const text = safeErrorText(error, '暂时无法读取已绑定的公众号');
      setNotice(text);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const bind = async () => {
    setBinding(true);
    try {
      const data = await apiClient.get<{ configured?: boolean; authUrl?: string | null; message?: string }>('/wechat-open/auth-url');
      const next = wechatAuthRedirect(data);
      if ('href' in next) {
        window.location.href = next.href;
        return;
      }
      setNotice(next.message);
      message.info(next.message);
    } catch (error) {
      const text = safeErrorText(error, '暂时无法发起公众号授权');
      setNotice(text);
      message.error(text);
    } finally {
      setBinding(false);
    }
  };

  const unbind = async (account: WechatAccountView) => {
    try {
      await apiClient.delete(`/wechat-open/accounts/${encodeURIComponent(account.id)}`);
      message.success(`已解绑公众号${account.nickname ? `「${account.nickname}」` : ''}`);
      await load();
    } catch (error) {
      message.error(safeErrorText(error, '解绑公众号没有成功，请稍后重试'));
    }
  };

  const accounts = view?.accounts ?? [];

  return (
    <section id="wechat-mp-bind" className="space-y-3" aria-label="微信公众号授权">
      <p className="text-sm text-zinc-700">
        只有微信公众号走官方接口。授权后可以选择已绑定的公众号，先保存到草稿箱，再由你确认发布。抖音、小红书、B站、视频号、微博、知乎仍是人工确认发布。
      </p>
      {loading ? <p className="text-sm text-zinc-500">正在读取已绑定的公众号…</p> : null}
      {notice ? <p className="text-sm text-amber-800" role="status">{notice}</p> : null}
      <ul className="space-y-2">
        {accounts.length === 0 && !loading ? <li className="text-sm text-zinc-600">还没有绑定公众号</li> : null}
        {accounts.map((account) => (
          <li key={account.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-medium text-zinc-900">{account.nickname || '未命名公众号'}</p>
              <p className="text-xs text-zinc-500">{account.accountType || '公众号'}</p>
            </div>
            <Button size="small" danger aria-label={`解绑公众号${account.nickname || ''}`} onClick={() => void unbind(account)}>
              解绑公众号
            </Button>
          </li>
        ))}
      </ul>
      <Button type="primary" loading={binding} onClick={() => void bind()}>
        授权绑定微信公众号
      </Button>
    </section>
  );
}
