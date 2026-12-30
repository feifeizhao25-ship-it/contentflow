import { csvCell } from '../publish/publish-log';
import { moneyNumber } from './upgrade-proration';

export const INVOICE_TITLE_TYPES = ['personal', 'enterprise'] as const;
export const INVOICE_TYPES = ['electronic_general', 'electronic_special'] as const;
export const INVOICE_STATUSES = ['pending', 'issued', 'rejected'] as const;

export type InvoiceTitleType = (typeof INVOICE_TITLE_TYPES)[number];
export type InvoiceKind = (typeof INVOICE_TYPES)[number];
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus | 'none', string> = {
  none: '未申请',
  pending: '审核中',
  issued: '已开具',
  rejected: '已驳回',
};

export const INVOICE_TITLE_TYPE_LABEL: Record<InvoiceTitleType, string> = {
  personal: '个人',
  enterprise: '企业',
};

export const INVOICE_TYPE_LABEL: Record<InvoiceKind, string> = {
  electronic_general: '电子普通发票',
  electronic_special: '电子专用发票',
};

const TAX_ID_RE = /^[0-9A-Z]{15,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TITLE_MAX = 100;
const NOTE_MAX = 500;
const REJECT_MAX = 200;
const INVOICE_NUMBER_MAX = 40;
const PDF_URL_MAX = 500;
const OPTIONAL_MAX = 120;

export interface InvoiceInfo {
  title_type: InvoiceTitleType;
  title: string;
  tax_id: string | null;
  invoice_type: InvoiceKind;
  email: string;
  bank_name: string | null;
  bank_account: string | null;
  address: string | null;
  phone: string | null;
  status: InvoiceStatus;
  requested_at: string;
  issued_at: string | null;
  invoice_number: string | null;
  invoice_pdf_url: string | null;
  reject_reason: string | null;
  note: string | null;
}

export interface InvoiceApplyInput {
  title_type?: unknown;
  title?: unknown;
  tax_id?: unknown;
  invoice_type?: unknown;
  email?: unknown;
  bank_name?: unknown;
  bank_account?: unknown;
  address?: unknown;
  phone?: unknown;
  note?: unknown;
}

export class InvoiceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvoiceValidationError';
  }
}

function asTrimmed(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function optionalText(value: unknown, label: string, max = OPTIONAL_MAX): string | null {
  const text = asTrimmed(value);
  if (!text) return null;
  if (text.length > max) throw new InvoiceValidationError(`${label}过长`);
  return text;
}

export function parseInvoiceStatus(value: unknown): InvoiceStatus | null {
  return INVOICE_STATUSES.includes(value as InvoiceStatus) ? (value as InvoiceStatus) : null;
}

export function readInvoiceInfo(raw: unknown): InvoiceInfo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const status = parseInvoiceStatus(row.status);
  const titleType = INVOICE_TITLE_TYPES.includes(row.title_type as InvoiceTitleType)
    ? (row.title_type as InvoiceTitleType)
    : null;
  const invoiceType = INVOICE_TYPES.includes(row.invoice_type as InvoiceKind)
    ? (row.invoice_type as InvoiceKind)
    : null;
  const title = asTrimmed(row.title);
  const email = asTrimmed(row.email);
  if (!status || !titleType || !invoiceType || !title || !email) return null;
  return {
    title_type: titleType,
    title,
    tax_id: asTrimmed(row.tax_id) || null,
    invoice_type: invoiceType,
    email,
    bank_name: asTrimmed(row.bank_name) || null,
    bank_account: asTrimmed(row.bank_account) || null,
    address: asTrimmed(row.address) || null,
    phone: asTrimmed(row.phone) || null,
    status,
    requested_at: asTrimmed(row.requested_at) || new Date(0).toISOString(),
    issued_at: asTrimmed(row.issued_at) || null,
    invoice_number: asTrimmed(row.invoice_number) || null,
    invoice_pdf_url: asTrimmed(row.invoice_pdf_url) || null,
    reject_reason: asTrimmed(row.reject_reason) || null,
    note: asTrimmed(row.note) || null,
  };
}

export function invoiceStatusOf(order: { invoice_requested?: boolean; invoice_info?: unknown }): InvoiceStatus | 'none' {
  const info = readInvoiceInfo(order.invoice_info);
  if (info) return info.status;
  return order.invoice_requested ? 'pending' : 'none';
}

export function canApplyInvoice(order: { status: string; invoice_requested?: boolean; invoice_info?: unknown }): boolean {
  if (order.status !== 'paid') return false;
  const status = invoiceStatusOf(order);
  return status === 'none' || status === 'rejected';
}

export function assertPaidInvoiceable(order: { status: string } | null): void {
  if (!order) throw new InvoiceValidationError('订单不存在或不属于当前账号');
  if (order.status === 'paid') return;
  if (order.status === 'refunded' || order.status === 'refund_pending') {
    throw new InvoiceValidationError('退款订单不能申请发票');
  }
  throw new InvoiceValidationError('只有已支付订单可以申请发票');
}

export function assertCanSubmitInvoice(order: { status: string; invoice_requested?: boolean; invoice_info?: unknown }): void {
  assertPaidInvoiceable(order);
  const status = invoiceStatusOf(order);
  if (status === 'pending') throw new InvoiceValidationError('该订单的开票申请正在审核中，请勿重复提交');
  if (status === 'issued') throw new InvoiceValidationError('该订单已开具发票，不能再次申请');
}

export function normalizeTaxId(value: unknown): string {
  return asTrimmed(value).toUpperCase();
}

export function validateInvoiceApply(input: InvoiceApplyInput): Omit<InvoiceInfo, 'status' | 'requested_at' | 'issued_at' | 'invoice_number' | 'invoice_pdf_url' | 'reject_reason'> {
  const titleType = asTrimmed(input.title_type);
  if (titleType !== 'personal' && titleType !== 'enterprise') {
    throw new InvoiceValidationError('请选择个人或企业抬头');
  }
  const title = asTrimmed(input.title);
  if (!title) throw new InvoiceValidationError('请填写发票抬头');
  if (title.length > TITLE_MAX) throw new InvoiceValidationError('发票抬头过长');

  const invoiceType = asTrimmed(input.invoice_type);
  if (invoiceType !== 'electronic_general' && invoiceType !== 'electronic_special') {
    throw new InvoiceValidationError('请选择电子普通发票或电子专用发票');
  }

  const email = asTrimmed(input.email).toLowerCase();
  if (!email) throw new InvoiceValidationError('请填写接收发票的邮箱');
  if (!EMAIL_RE.test(email) || email.length > 120) throw new InvoiceValidationError('请填写有效的接收邮箱');

  const taxId = normalizeTaxId(input.tax_id);
  if (titleType === 'enterprise' || invoiceType === 'electronic_special') {
    if (!taxId) throw new InvoiceValidationError('企业抬头必须填写纳税人识别号');
  }
  if (taxId && !TAX_ID_RE.test(taxId)) {
    throw new InvoiceValidationError('纳税人识别号须为 15 至 20 位大写字母或数字');
  }
  if (invoiceType === 'electronic_special') {
    if (titleType !== 'enterprise') throw new InvoiceValidationError('电子专用发票须使用企业抬头');
    if (!taxId) throw new InvoiceValidationError('电子专用发票须填写纳税人识别号');
  }
  if (titleType === 'personal' && invoiceType === 'electronic_special') {
    throw new InvoiceValidationError('个人抬头不能申请电子专用发票');
  }

  const note = optionalText(input.note, '备注', NOTE_MAX);
  return {
    title_type: titleType,
    title,
    tax_id: taxId || null,
    invoice_type: invoiceType,
    email,
    bank_name: optionalText(input.bank_name, '开户行'),
    bank_account: optionalText(input.bank_account, '银行账号'),
    address: optionalText(input.address, '地址'),
    phone: optionalText(input.phone, '电话', 40),
    note,
  };
}

export function buildPendingInvoiceInfo(
  fields: ReturnType<typeof validateInvoiceApply>,
  now = new Date(),
): InvoiceInfo {
  return {
    ...fields,
    status: 'pending',
    requested_at: now.toISOString(),
    issued_at: null,
    invoice_number: null,
    invoice_pdf_url: null,
    reject_reason: null,
  };
}

export function validateIssueInput(input: { invoice_number?: unknown; invoice_pdf_url?: unknown; note?: unknown }): {
  invoice_number: string;
  invoice_pdf_url: string | null;
  note: string | null;
} {
  const invoiceNumber = asTrimmed(input.invoice_number);
  if (!invoiceNumber) throw new InvoiceValidationError('请填写发票号码');
  if (invoiceNumber.length > INVOICE_NUMBER_MAX) throw new InvoiceValidationError('发票号码过长');
  const pdf = asTrimmed(input.invoice_pdf_url);
  if (pdf) {
    if (pdf.length > PDF_URL_MAX) throw new InvoiceValidationError('发票文件链接过长');
    let parsed: URL;
    try {
      parsed = new URL(pdf);
    } catch {
      throw new InvoiceValidationError('发票文件链接格式不正确');
    }
    if (parsed.protocol !== 'https:') throw new InvoiceValidationError('发票文件链接须为 https 地址');
  }
  return {
    invoice_number: invoiceNumber,
    invoice_pdf_url: pdf || null,
    note: optionalText(input.note, '备注', NOTE_MAX),
  };
}

export function validateRejectReason(value: unknown): string {
  const reason = asTrimmed(value);
  if (!reason) throw new InvoiceValidationError('请填写驳回原因');
  if (reason.length > REJECT_MAX) throw new InvoiceValidationError('驳回原因过长');
  return reason;
}

export function presentUserInvoiceOrder(order: any) {
  const info = readInvoiceInfo(order.invoice_info);
  const status = invoiceStatusOf(order);
  return {
    order_no: order.order_no,
    product_name: order.product_name || order.plan_id || '会员套餐',
    plan_id: order.plan_id,
    billing_cycle: order.billing_cycle,
    amount: moneyNumber(order.amount),
    currency: order.currency || 'CNY',
    status: order.status,
    paid_at: order.paid_at ? new Date(order.paid_at).toISOString() : null,
    invoice_requested: Boolean(order.invoice_requested),
    invoice_status: status,
    invoice_status_label: INVOICE_STATUS_LABEL[status],
    can_apply: canApplyInvoice(order),
    invoice_info: info,
  };
}

export function presentAdminInvoiceRow(order: any) {
  const info = readInvoiceInfo(order.invoice_info);
  const status = invoiceStatusOf(order);
  return {
    order_no: order.order_no,
    tenant_id: order.tenant_id,
    tenant_name: order.tenant?.name || '',
    product_name: order.product_name || order.plan_id || '会员套餐',
    amount: moneyNumber(order.amount),
    currency: order.currency || 'CNY',
    paid_at: order.paid_at ? new Date(order.paid_at).toISOString() : null,
    invoice_status: status,
    invoice_status_label: INVOICE_STATUS_LABEL[status],
    invoice_info: info,
  };
}

export const INVOICE_CSV_HEADERS = [
  '订单号',
  '工作区',
  '商品名称',
  '支付金额',
  '支付时间',
  '抬头类型',
  '发票抬头',
  '纳税人识别号',
  '发票类型',
  '接收邮箱',
  '开户行',
  '银行账号',
  '地址',
  '电话',
  '申请时间',
  '开票状态',
  '发票号码',
  '发票链接',
  '驳回原因',
  '备注',
];

export function invoiceRowsToCsv(rows: ReturnType<typeof presentAdminInvoiceRow>[]): string {
  const lines = [INVOICE_CSV_HEADERS.map(csvCell).join(',')];
  for (const row of rows) {
    const info = row.invoice_info;
    lines.push([
      row.order_no,
      row.tenant_name,
      row.product_name,
      row.amount.toFixed(2),
      row.paid_at || '',
      info ? INVOICE_TITLE_TYPE_LABEL[info.title_type] : '',
      info?.title || '',
      info?.tax_id || '',
      info ? INVOICE_TYPE_LABEL[info.invoice_type] : '',
      info?.email || '',
      info?.bank_name || '',
      info?.bank_account || '',
      info?.address || '',
      info?.phone || '',
      info?.requested_at || '',
      row.invoice_status_label,
      info?.invoice_number || '',
      info?.invoice_pdf_url || '',
      info?.reject_reason || '',
      info?.note || '',
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function parseAdminStatusFilter(value: unknown): InvoiceStatus | 'all' {
  const text = asTrimmed(value);
  if (!text || text === 'all') return 'all';
  const status = parseInvoiceStatus(text);
  if (!status) throw new InvoiceValidationError('开票状态筛选无效');
  return status;
}

export function normalizeInvoicePaging(page: unknown, pageSize: unknown): { page: number; pageSize: number } {
  const parsedPage = Number(page);
  const parsedSize = Number(pageSize);
  const safePage = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const safeSize = Number.isInteger(parsedSize) && parsedSize > 0 ? Math.min(parsedSize, 100) : 20;
  return { page: safePage, pageSize: safeSize };
}
