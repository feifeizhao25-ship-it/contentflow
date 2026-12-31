'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Empty, Form, Input, Modal, Radio, Space, Tag, Typography } from 'antd';
import { message } from '@/lib/antd-app';
import { apiClient } from '@/lib/api-client';
import { safeErrorText } from '@/lib/api-error';
import {
  EMPTY_INVOICE_FORM,
  INVOICE_STATUS_LABEL,
  emptyInvoiceOrdersMessage,
  invoiceActionLabel,
  invoiceFormError,
  type InvoiceFormValues,
  type InvoiceStatus,
} from '@/lib/invoice';

const { Paragraph, Text } = Typography;

interface InvoiceInfo {
  title_type: 'personal' | 'enterprise';
  title: string;
  tax_id: string | null;
  invoice_type: 'electronic_general' | 'electronic_special';
  email: string;
  status: Exclude<InvoiceStatus, 'none'>;
  invoice_number: string | null;
  invoice_pdf_url: string | null;
  reject_reason: string | null;
}

interface InvoiceOrder {
  order_no: string;
  product_name: string;
  amount: number;
  paid_at: string | null;
  invoice_status: InvoiceStatus;
  invoice_status_label: string;
  can_apply: boolean;
  invoice_info: InvoiceInfo | null;
}

const STATUS_COLOR: Record<InvoiceStatus, string> = {
  none: 'default',
  pending: 'gold',
  issued: 'green',
  rejected: 'orange',
};

function formatPaidAt(value: string | null) {
  if (!value) return '支付时间未知';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '支付时间未知';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).format(date);
}

export function InvoicePanel() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<InvoiceOrder[]>([]);
  const [empty, setEmpty] = useState(true);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<InvoiceOrder | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form] = Form.useForm<InvoiceFormValues>();

  const load = useCallback(async (alive: () => boolean) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<{ orders?: InvoiceOrder[]; empty?: boolean }>('/billing/invoice-orders');
      if (!alive()) return;
      const rows = Array.isArray(data?.orders) ? data.orders : [];
      setOrders(rows);
      setEmpty(data?.empty === true || rows.length === 0);
    } catch (err) {
      if (!alive()) return;
      setOrders([]);
      setEmpty(true);
      setError(safeErrorText(err, '开票订单暂时没有加载成功，请稍后重试'));
    } finally {
      if (alive()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void load(() => mounted);
    return () => { mounted = false; };
  }, [load]);

  const openApply = (order: InvoiceOrder) => {
    setCurrent(order);
    setFormError(null);
    const info = order.invoice_info;
    form.setFieldsValue({
      ...EMPTY_INVOICE_FORM,
      title_type: info?.title_type || '',
      title: info?.title || '',
      tax_id: info?.tax_id || '',
      invoice_type: info?.invoice_type || 'electronic_general',
      email: info?.email || '',
    });
    setOpen(true);
  };

  const submit = async () => {
    if (!current) return;
    const values = { ...EMPTY_INVOICE_FORM, ...form.getFieldsValue() };
    const invalid = invoiceFormError(values);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await apiClient.post(`/billing/invoice-orders/${encodeURIComponent(current.order_no)}/invoice`, {
        title_type: values.title_type,
        title: values.title.trim(),
        tax_id: values.tax_id.trim().toUpperCase(),
        invoice_type: values.invoice_type,
        email: values.email.trim(),
        bank_name: values.bank_name.trim(),
        bank_account: values.bank_account.trim(),
        address: values.address.trim(),
        phone: values.phone.trim(),
        note: values.note.trim(),
      });
      message.success('开票申请已提交，财务开具后会按接收邮箱发送');
      setOpen(false);
      await load(() => true);
    } catch (err) {
      setFormError(safeErrorText(err, '开票申请没有提交成功，请稍后重试'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="数电发票" data-testid="invoice-panel">
      <Paragraph style={{ color: '#3f3f46', marginBottom: 16 }}>
        已支付订单可在此提交数电发票申请。请填写抬头、税号与接收邮箱，财务开具后会发送到该邮箱。退款或未支付订单不能申请。
      </Paragraph>
      {error ? <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} /> : null}
      {loading ? <Text type="secondary">正在读取可开票订单…</Text> : null}
      {!loading && !error && empty ? (
        <Empty description={emptyInvoiceOrdersMessage(true)} />
      ) : null}
      {!loading && !error && !empty ? (
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          {orders.map((order) => {
            const action = invoiceActionLabel(order.invoice_status);
            return (
              <div
                key={order.order_no}
                data-testid="invoice-order"
                style={{ border: '1px solid #e4e4e7', borderRadius: 12, padding: 16 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: 600, color: '#18181b' }}>{order.product_name}</div>
                    <div style={{ color: '#3f3f46', fontSize: 13 }}>
                      订单号 {order.order_no} · ¥{Number(order.amount).toFixed(2)} · {formatPaidAt(order.paid_at)}
                    </div>
                  </div>
                  <Tag color={STATUS_COLOR[order.invoice_status]}>{order.invoice_status_label || INVOICE_STATUS_LABEL[order.invoice_status]}</Tag>
                </div>
                {order.invoice_status === 'rejected' && order.invoice_info?.reject_reason ? (
                  <Alert type="warning" showIcon style={{ marginTop: 12 }} message={`驳回原因：${order.invoice_info.reject_reason}`} />
                ) : null}
                {order.invoice_status === 'issued' ? (
                  <Paragraph style={{ marginTop: 12, marginBottom: 0, color: '#3f3f46' }}>
                    发票号码 {order.invoice_info?.invoice_number || '已开具'}
                    {order.invoice_info?.invoice_pdf_url ? (
                      <>
                        {' · '}
                        <a href={order.invoice_info.invoice_pdf_url} target="_blank" rel="noopener noreferrer">查看或下载发票</a>
                      </>
                    ) : ' · 财务已开具，请查收邮箱'}
                  </Paragraph>
                ) : null}
                {action && order.invoice_status !== 'issued' ? (
                  <Button type="primary" style={{ marginTop: 12 }} onClick={() => openApply(order)}>
                    {action}
                  </Button>
                ) : null}
              </div>
            );
          })}
        </Space>
      ) : null}

      {open ? <Modal
        title={current?.invoice_status === 'rejected' ? '修改开票申请' : '申请开票'}
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => void submit()}
        okText="提交申请"
        cancelText="取消"
        confirmLoading={saving}
        destroyOnClose
      >
        <Form form={form} layout="vertical" initialValues={EMPTY_INVOICE_FORM}>
          <Form.Item label="抬头类型" name="title_type" rules={[{ required: true, message: '请选择个人或企业抬头' }]}>
            <Radio.Group aria-label="抬头类型">
              <Radio value="personal">个人</Radio>
              <Radio value="enterprise">企业</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item label="发票抬头" name="title" rules={[{ required: true, message: '请填写发票抬头' }]}>
            <Input placeholder="个人姓名或企业全称" maxLength={100} />
          </Form.Item>
          <Form.Item label="发票类型" name="invoice_type">
            <Radio.Group aria-label="发票类型">
              <Radio value="electronic_general">电子普通发票</Radio>
              <Radio value="electronic_special">电子专用发票</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item label="纳税人识别号" name="tax_id" extra="企业抬头必填，15 至 20 位大写字母或数字">
            <Input placeholder="企业抬头必填" maxLength={20} />
          </Form.Item>
          <Form.Item label="接收邮箱" name="email" rules={[{ required: true, message: '请填写接收发票的邮箱' }]}>
            <Input placeholder="用于接收电子发票" maxLength={120} />
          </Form.Item>
          <Form.Item label="开户行（选填）" name="bank_name">
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item label="银行账号（选填）" name="bank_account">
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item label="地址（选填）" name="address">
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item label="电话（选填）" name="phone">
            <Input maxLength={40} />
          </Form.Item>
          <Form.Item label="备注（选填）" name="note">
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
          {formError ? <Alert type="error" showIcon message={formError} /> : null}
        </Form>
      </Modal> : null}
    </Card>
  );
}
