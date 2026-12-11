'use client';

/**
 * 开发者 API 密钥（开发文档 PRODUCT_DEV_DOC_v3 §2.2「API Keys：带 Scope 的密钥管理」）。
 * 2026-12-11 实测：后端 /developer/keys 已有，网页开发者中心只有 Webhook，没有密钥入口。
 * 创建受后端开关 DEVELOPER_API_KEYS_ENABLED 控制（默认关闭，是否开放由负责人决定）；
 * 关闭时显示后端返回的中文原因，不假装创建成功。明文密钥只在创建当次显示一次。
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Input, Table, Tag, Typography } from 'antd';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import { parseDeveloperKeys, scopeNameZh, type DeveloperKeyView } from '@/lib/developer-keys';

export function ApiKeySettings() {
  const [keys, setKeys] = useState<DeveloperKeyView[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setKeys(parseDeveloperKeys(await apiClient.get('/developer/keys', { redirectOn401: false })));
    } catch (e) {
      setError(safeErrorText(e, '暂时读不到密钥列表'));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setError(''); setSecret('');
    if (!name.trim()) { setError('请先给密钥起个名字，例如「官网同步」'); return; }
    setCreating(true);
    try {
      const res: any = await apiClient.post('/developer/keys', { name: name.trim() });
      const data = res?.data ?? res;
      if (typeof data?.secret === 'string') setSecret(data.secret);
      setName('');
      await load();
    } catch (e) {
      setError(safeErrorText(e, '密钥创建失败'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Card className="rounded-[24px] border-none mb-6" data-testid="api-key-settings" title="API 密钥">
      <p className="text-sm text-zinc-700 mb-3">用于从你自己的系统调用分发侠接口（创建内容、生成内容包）。密钥只在创建时显示一次，请立即保存。</p>
      <div className="flex gap-2 flex-wrap">
        <Input aria-label="密钥名称" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="密钥名称，例如：官网同步" className="max-w-xs" />
        <Button type="primary" loading={creating} onClick={create}>创建密钥</Button>
      </div>
      {error && <Alert className="mt-3" type="warning" showIcon message={error} />}
      {secret && (
        <Alert className="mt-3" type="success" showIcon message="密钥已创建，只显示这一次"
          description={<Typography.Text copyable code>{secret}</Typography.Text>} />
      )}
      <Table
        className="mt-4"
        size="small"
        rowKey="id"
        loading={loading}
        pagination={false}
        scroll={{ x: true }}
        locale={{ emptyText: '还没有密钥' }}
        dataSource={keys}
        columns={[
          { title: '名称', dataIndex: 'name' },
          { title: '前缀', dataIndex: 'prefix', render: (v: string) => (v ? <code>{v}…</code> : '—') },
          { title: '权限', dataIndex: 'scopes', render: (v: string[]) => v.map((s) => <Tag key={s}>{scopeNameZh(s)}</Tag>) },
          { title: '创建时间', dataIndex: 'createdAt', render: (v: string) => (v ? new Date(v).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '—') },
        ]}
      />
    </Card>
  );
}
