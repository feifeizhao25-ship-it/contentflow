import {
  InvoiceValidationError,
  assertCanSubmitInvoice,
  canApplyInvoice,
  invoiceRowsToCsv,
  invoiceStatusOf,
  presentAdminInvoiceRow,
  validateInvoiceApply,
  validateIssueInput,
  validateRejectReason,
} from './invoice';

const paid = { status: 'paid', invoice_requested: false, invoice_info: null };

describe('数电发票校验', () => {
  it('已支付且未申请的订单可以申请', () => {
    expect(canApplyInvoice(paid)).toBe(true);
    expect(invoiceStatusOf(paid)).toBe('none');
  });

  it('未支付和退款订单不能申请', () => {
    expect(() => assertCanSubmitInvoice({ status: 'pending' })).toThrow('只有已支付订单可以申请发票');
    expect(() => assertCanSubmitInvoice({ status: 'refunded' })).toThrow('退款订单不能申请发票');
    expect(() => assertCanSubmitInvoice({ status: 'refund_pending' })).toThrow('退款订单不能申请发票');
  });

  it('审核中和已开具不能重复提交，驳回后可以重提', () => {
    const pending = {
      status: 'paid',
      invoice_requested: true,
      invoice_info: { title_type: 'personal', title: '张三', invoice_type: 'electronic_general', email: 'a@example.com', status: 'pending' },
    };
    const issued = { ...pending, invoice_info: { ...pending.invoice_info, status: 'issued' } };
    const rejected = { ...pending, invoice_info: { ...pending.invoice_info, status: 'rejected', reject_reason: '抬头不符' } };
    expect(() => assertCanSubmitInvoice(pending)).toThrow('请勿重复提交');
    expect(() => assertCanSubmitInvoice(issued)).toThrow('已开具发票');
    expect(canApplyInvoice(rejected)).toBe(true);
  });

  it('企业税号须为 15 至 20 位大写字母数字，并自动转成大写', () => {
    expect(() => validateInvoiceApply({
      title_type: 'enterprise', title: '北京示例科技有限公司', invoice_type: 'electronic_general', email: 'finance@example.com', tax_id: '123',
    })).toThrow(InvoiceValidationError);
    const ok = validateInvoiceApply({
      title_type: 'enterprise',
      title: '北京示例科技有限公司',
      invoice_type: 'electronic_general',
      email: 'Finance@example.com',
      tax_id: '91110108ma01234567',
    });
    expect(ok.tax_id).toBe('91110108MA01234567');
    expect(ok.email).toBe('finance@example.com');
  });

  it('电子专票须企业抬头和税号，个人普票可以不填税号', () => {
    expect(() => validateInvoiceApply({
      title_type: 'personal', title: '张三', invoice_type: 'electronic_special', email: 'a@example.com', tax_id: '91110108MA01234567',
    })).toThrow('电子专用发票须使用企业抬头');
    const personal = validateInvoiceApply({
      title_type: 'personal', title: '张三', invoice_type: 'electronic_general', email: 'a@example.com',
    });
    expect(personal.tax_id).toBeNull();
  });

  it('开具须填写发票号码，链接须为 https；驳回须填写中文原因', () => {
    expect(() => validateIssueInput({ invoice_number: '' })).toThrow('请填写发票号码');
    expect(() => validateIssueInput({ invoice_number: '123', invoice_pdf_url: 'http://example.com/a.pdf' })).toThrow('https');
    expect(validateIssueInput({ invoice_number: ' 24442000000012345678 ', invoice_pdf_url: 'https://example.com/a.pdf' }).invoice_number)
      .toBe('24442000000012345678');
    expect(() => validateRejectReason('')).toThrow('请填写驳回原因');
    expect(validateRejectReason(' 抬头与营业执照不一致 ')).toBe('抬头与营业执照不一致');
  });

  it('导出表格会转义公式前缀，防止用表格软件打开时执行', () => {
    const csv = invoiceRowsToCsv([
      presentAdminInvoiceRow({
        order_no: 'CF1',
        tenant_id: 't1',
        tenant: { name: '=CMD()' },
        product_name: '专业版',
        amount: 99,
        currency: 'CNY',
        paid_at: '2026-12-01T00:00:00.000Z',
        invoice_requested: true,
        invoice_info: {
          title_type: 'enterprise',
          title: '+恶意抬头',
          tax_id: '91110108MA01234567',
          invoice_type: 'electronic_general',
          email: 'finance@example.com',
          status: 'pending',
          requested_at: '2026-12-02T00:00:00.000Z',
        },
      }),
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD()");
    expect(csv).toContain("'+恶意抬头");
    expect(csv).toContain('审核中');
  });
});
