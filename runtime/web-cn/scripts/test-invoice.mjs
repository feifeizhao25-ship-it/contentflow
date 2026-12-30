/**
 * 国内版数电发票：表单校验、空状态文案，以及设置页 / 定价问答 / 管理页入口。
 *   node --import ./scripts/ts-extensionless.mjs --experimental-strip-types scripts/test-invoice.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EMPTY_INVOICE_FORM,
  emptyInvoiceOrdersMessage,
  invoiceActionLabel,
  invoiceFormError,
} from '../src/lib/invoice.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, fn) {
  try { fn(); console.log(`  PASS ${name}`); } catch (error) { failures += 1; console.error(`  FAIL ${name}: ${error.message}`); }
}

console.log('invoice tests');

check('表单缺抬头、邮箱或企业税号时给出中文原因', () => {
  assert.equal(invoiceFormError({ ...EMPTY_INVOICE_FORM }), '请选择个人或企业抬头');
  assert.equal(invoiceFormError({ ...EMPTY_INVOICE_FORM, title_type: 'personal', title: '', email: 'a@example.com' }), '请填写发票抬头');
  assert.equal(invoiceFormError({ ...EMPTY_INVOICE_FORM, title_type: 'personal', title: '张三', email: '' }), '请填写接收发票的邮箱');
  assert.equal(invoiceFormError({ ...EMPTY_INVOICE_FORM, title_type: 'enterprise', title: '示例公司', email: 'a@example.com', tax_id: '' }), '企业抬头必须填写纳税人识别号');
  assert.equal(invoiceFormError({ ...EMPTY_INVOICE_FORM, title_type: 'enterprise', title: '示例公司', email: 'a@example.com', tax_id: '123' }), '纳税人识别号须为 15 至 20 位大写字母或数字');
  assert.equal(invoiceFormError({
    ...EMPTY_INVOICE_FORM, title_type: 'personal', title: '张三', email: 'a@example.com', invoice_type: 'electronic_special', tax_id: '91110108MA01234567',
  }), '电子专用发票须使用企业抬头');
  assert.equal(invoiceFormError({
    ...EMPTY_INVOICE_FORM, title_type: 'enterprise', title: '示例公司', email: 'finance@example.com', tax_id: '91110108MA01234567',
  }), null);
});

check('状态对应申请、重提和查看，空列表有真实空状态', () => {
  assert.equal(invoiceActionLabel('none'), '申请开票');
  assert.equal(invoiceActionLabel('rejected'), '修改并重新提交');
  assert.equal(invoiceActionLabel('issued'), '查看发票');
  assert.equal(invoiceActionLabel('pending'), null);
  assert.match(emptyInvoiceOrdersMessage(true), /暂无已支付订单/);
  assert.equal(emptyInvoiceOrdersMessage(false), '');
});

check('设置页、定价问答和管理页接入真实开票流程', () => {
  const settings = read('src/app/(main)/settings/page.tsx');
  const panel = read('src/components/billing/InvoicePanel.tsx');
  const invoiceLib = read('src/lib/invoice.ts');
  const pricing = read('src/app/(main)/pricing/page.tsx');
  const admin = read('src/app/(main)/admin/invoices/page.tsx');
  assert.match(settings, /InvoicePanel/);
  assert.match(panel, /\/billing\/invoice-orders/);
  assert.match(panel, /申请开票/);
  assert.match(panel, /emptyInvoiceOrdersMessage/);
  assert.match(invoiceLib, /暂无已支付订单/);
  assert.match(invoiceLib, /审核中/);
  assert.match(pricing, /需要发票怎么办？/);
  assert.match(pricing, /已支付订单可在账单/);
  assert.doesNotMatch(pricing, /请在付款前向服务方确认开票种类/);
  assert.doesNotMatch(pricing, /税率/);
  assert.match(admin, /\/admin\/invoices/);
  assert.match(admin, /导出表格/);
  assert.match(admin, /标记已开具/);
  assert.match(read('src/components/layout/MainLayout.tsx'), /href="\/admin\/invoices"/);
  assert.match(settings, /href="\/admin\/invoices"/);
});

if (failures) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log('invoice tests passed');
