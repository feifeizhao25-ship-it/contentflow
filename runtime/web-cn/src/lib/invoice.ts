export type InvoiceTitleType = 'personal' | 'enterprise';
export type InvoiceKind = 'electronic_general' | 'electronic_special';
export type InvoiceStatus = 'none' | 'pending' | 'issued' | 'rejected';

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  none: '未申请',
  pending: '审核中',
  issued: '已开具',
  rejected: '已驳回',
};

export interface InvoiceFormValues {
  title_type: InvoiceTitleType | '';
  title: string;
  tax_id: string;
  invoice_type: InvoiceKind | '';
  email: string;
  bank_name: string;
  bank_account: string;
  address: string;
  phone: string;
  note: string;
}

export const EMPTY_INVOICE_FORM: InvoiceFormValues = {
  title_type: '',
  title: '',
  tax_id: '',
  invoice_type: 'electronic_general',
  email: '',
  bank_name: '',
  bank_account: '',
  address: '',
  phone: '',
  note: '',
};

const TAX_ID_RE = /^[0-9A-Z]{15,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function invoiceFormError(values: InvoiceFormValues): string | null {
  if (values.title_type !== 'personal' && values.title_type !== 'enterprise') return '请选择个人或企业抬头';
  if (!values.title.trim()) return '请填写发票抬头';
  if (values.invoice_type !== 'electronic_general' && values.invoice_type !== 'electronic_special') {
    return '请选择电子普通发票或电子专用发票';
  }
  const email = values.email.trim();
  if (!email) return '请填写接收发票的邮箱';
  if (!EMAIL_RE.test(email)) return '请填写有效的接收邮箱';
  const taxId = values.tax_id.trim().toUpperCase();
  if ((values.title_type === 'enterprise' || values.invoice_type === 'electronic_special') && !taxId) {
    return '企业抬头必须填写纳税人识别号';
  }
  if (taxId && !TAX_ID_RE.test(taxId)) return '纳税人识别号须为 15 至 20 位大写字母或数字';
  if (values.invoice_type === 'electronic_special' && values.title_type !== 'enterprise') {
    return '电子专用发票须使用企业抬头';
  }
  return null;
}

export function invoiceActionLabel(status: InvoiceStatus): string | null {
  if (status === 'none') return '申请开票';
  if (status === 'rejected') return '修改并重新提交';
  if (status === 'issued') return '查看发票';
  return null;
}

export function emptyInvoiceOrdersMessage(empty: boolean): string {
  return empty ? '暂无已支付订单。付款成功后，可在此申请数电发票。' : '';
}
