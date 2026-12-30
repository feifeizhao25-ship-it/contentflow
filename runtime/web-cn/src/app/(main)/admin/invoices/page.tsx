'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Card, Empty, Input, Result, Skeleton, Tag } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient, FriendlyApiError } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';

type StatusFilter = 'all' | 'pending' | 'issued' | 'rejected';

interface InvoiceInfo {
  title: string;
  tax_id: string | null;
  email: string;
  invoice_type: string;
  title_type: string;
  invoice_number: string | null;
  invoice_pdf_url: string | null;
  reject_reason: string | null;
  bank_name: string | null;
  bank_account: string | null;
  address: string | null;
  phone: string | null;
}

interface InvoiceItem {
  order_no: string;
  tenant_name: string;
  product_name: string;
  amount: number;
  paid_at: string | null;
  invoice_status: StatusFilter;
  invoice_status_label: string;
  invoice_info: InvoiceInfo | null;
}

interface InvoiceList {
  items: InvoiceItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: { pending: number; issued: number; rejected: number };
}

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '审核中' },
  { value: 'issued', label: '已开具' },
  { value: 'rejected', label: '已驳回' },
];

const STATUS_COLOR: Record<string, string> = {
  pending: 'gold',
  issued: 'green',
  rejected: 'orange',
};

export default function AdminInvoicesPage() {
  const [state, setState] = useState<'loading' | 'denied' | 'error' | 'ready'>('loading');
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvoiceList | null>(null);
  const [issueNo, setIssueNo] = useState<Record<string, string>>({});
  const [issueUrl, setIssueUrl] = useState<Record<string, string>>({});
  const [issueNote, setIssueNote] = useState<Record<string, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({ status, page: String(page), pageSize: '20' });
      const list = await apiClient.get<InvoiceList>(`/admin/invoices?${query.toString()}`);
      setData(list);
      setState('ready');
    } catch (error) {
      setState(error instanceof FriendlyApiError && error.status === 403 ? 'denied' : 'error');
    }
  }, [page, status]);

  useEffect(() => { void load(); }, [load]);

  const exportCsv = async () => {
    try {
      await apiClient.download(`/admin/invoices/export?status=${encodeURIComponent(status)}`, '开票申请.csv');
      message.success('已导出开票申请表格');
    } catch (error) {
      message.error(safeErrorText(error, '导出失败，请稍后重试'));
    }
  };

  const issue = async (orderNo: string) => {
    const invoiceNumber = (issueNo[orderNo] ?? '').trim();
    if (!invoiceNumber) {
      message.warning('请填写发票号码');
      return;
    }
    setBusy(orderNo);
    try {
      await apiClient.post(`/admin/invoices/${encodeURIComponent(orderNo)}/issue`, {
        invoice_number: invoiceNumber,
        invoice_pdf_url: (issueUrl[orderNo] ?? '').trim(),
        note: (issueNote[orderNo] ?? '').trim(),
      });
      message.success('已标记为已开具');
      await load();
    } catch (error) {
      message.error(safeErrorText(error, '开具结果没有保存，请稍后重试'));
    } finally {
      setBusy(null);
    }
  };

  const reject = async (orderNo: string) => {
    const reason = (rejectReason[orderNo] ?? '').trim();
    if (!reason) {
      message.warning('请填写驳回原因');
      return;
    }
    setBusy(orderNo);
    try {
      await apiClient.post(`/admin/invoices/${encodeURIComponent(orderNo)}/reject`, { reject_reason: reason });
      message.success('已驳回该申请');
      await load();
    } catch (error) {
      message.error(safeErrorText(error, '驳回没有保存，请稍后重试'));
    } finally {
      setBusy(null);
    }
  };

  if (state === 'loading') return <div className="max-w-5xl mx-auto px-4 py-6"><Skeleton active /></div>;
  if (state === 'denied') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <Result status="403" title="没有访问权限" subTitle="开票申请处理只对工作区所有者和管理员开放。" />
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <Result status="warning" title="开票申请暂时没有加载成功" extra={<Button onClick={() => { setState('loading'); void load(); }}>重新加载</Button>} />
      </div>
    );
  }

  const items = data?.items ?? [];

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5" data-testid="admin-invoices">
      <div className="bg-white border border-zinc-200 rounded-3xl p-6 shadow-sm">
        <h1 className="text-2xl font-semibold text-zinc-900">开票申请管理</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-700">
          这里汇总用户提交的数电发票申请。导出表格后，可按抬头、税号和接收邮箱在电子税务局开具，再回填发票号码与文件链接。
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="开票状态">
          {FILTERS.map((option) => (
            <Button
              key={option.value}
              type={status === option.value ? 'primary' : 'default'}
              aria-pressed={status === option.value}
              onClick={() => { setStatus(option.value); setPage(1); }}
            >
              {option.label}
            </Button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => void exportCsv()}>导出表格</Button>
          <span className="text-sm text-zinc-600">
            审核中 {data?.counts.pending ?? 0} · 已开具 {data?.counts.issued ?? 0} · 已驳回 {data?.counts.rejected ?? 0}
          </span>
        </div>
      </div>

      {items.length === 0 ? <Empty description="这个筛选条件下没有开票申请" /> : items.map((item) => (
        <Card key={item.order_no} className="rounded-3xl" data-testid="admin-invoice-item">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-zinc-900">{item.invoice_info?.title || '未填写抬头'}</h2>
            <Tag color={STATUS_COLOR[item.invoice_status] || 'default'}>{item.invoice_status_label}</Tag>
          </div>
          <p className="mt-2 text-sm leading-6 text-zinc-700">
            订单号 {item.order_no} · {item.tenant_name || '未命名工作区'} · {item.product_name} · ¥{Number(item.amount).toFixed(2)}
          </p>
          <p className="mt-1 text-sm leading-6 text-zinc-700">
            税号 {item.invoice_info?.tax_id || '未填写'} · 邮箱 {item.invoice_info?.email || '未填写'}
          </p>
          {item.invoice_status === 'issued' ? (
            <p className="mt-2 text-sm text-zinc-700">发票号码 {item.invoice_info?.invoice_number || '已开具'}</p>
          ) : null}
          {item.invoice_status === 'rejected' ? (
            <p className="mt-2 text-sm text-zinc-700">驳回原因 {item.invoice_info?.reject_reason || '未填写'}</p>
          ) : null}
          {item.invoice_status === 'pending' ? (
            <div className="mt-4 space-y-3 rounded-2xl border border-zinc-200 p-4">
              <Input
                aria-label="发票号码"
                placeholder="请填写发票号码"
                value={issueNo[item.order_no] ?? ''}
                onChange={(event) => setIssueNo((current) => ({ ...current, [item.order_no]: event.target.value }))}
              />
              <Input
                aria-label="数电发票链接"
                placeholder="数电发票文件链接（选填，须为 https）"
                value={issueUrl[item.order_no] ?? ''}
                onChange={(event) => setIssueUrl((current) => ({ ...current, [item.order_no]: event.target.value }))}
              />
              <Input
                aria-label="开具备注"
                placeholder="备注（选填）"
                value={issueNote[item.order_no] ?? ''}
                onChange={(event) => setIssueNote((current) => ({ ...current, [item.order_no]: event.target.value }))}
              />
              <Button type="primary" loading={busy === item.order_no} onClick={() => void issue(item.order_no)}>标记已开具</Button>
              <Input.TextArea
                aria-label="驳回原因"
                placeholder="驳回原因（必填）"
                value={rejectReason[item.order_no] ?? ''}
                onChange={(event) => setRejectReason((current) => ({ ...current, [item.order_no]: event.target.value }))}
              />
              <Button danger loading={busy === item.order_no} onClick={() => void reject(item.order_no)}>驳回申请</Button>
            </div>
          ) : null}
        </Card>
      ))}

      {data && data.total > data.pageSize ? (
        <div className="flex gap-2">
          <Button disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>上一页</Button>
          <Button disabled={page * data.pageSize >= data.total} onClick={() => setPage((current) => current + 1)}>下一页</Button>
        </div>
      ) : null}
    </div>
  );
}
