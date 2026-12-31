import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const request = require('supertest');
import { configureApp } from '../../bootstrap';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../database/prisma.service';
import { InvoiceAdminController } from './invoice-admin.controller';
import { InvoiceController } from './invoice.controller';
import { InvoiceService } from './invoice.service';

function createInvoiceDb() {
  const users = [
    { id: 'owner-1', tenant_id: 'tenant-1', role: 'owner', status: 'active' },
    { id: 'admin-1', tenant_id: 'tenant-1', role: 'admin', status: 'active' },
    { id: 'member-1', tenant_id: 'tenant-1', role: 'member', status: 'active' },
    { id: 'owner-2', tenant_id: 'tenant-2', role: 'owner', status: 'active' },
  ];
  const orders: Array<Record<string, any>> = [
    {
      order_no: 'CF-PAID-1', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
      product_name: '专业版', amount: 99, currency: 'CNY', status: 'paid',
      paid_at: new Date('2026-12-01T02:00:00.000Z'), invoice_requested: false, invoice_info: null,
      created_at: new Date('2026-12-01T01:00:00.000Z'), updated_at: new Date('2026-12-01T02:00:00.000Z'),
    },
    {
      order_no: 'CF-PENDING-1', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
      product_name: '专业版', amount: 99, currency: 'CNY', status: 'pending',
      paid_at: null, invoice_requested: false, invoice_info: null,
      created_at: new Date('2026-12-02T01:00:00.000Z'), updated_at: new Date('2026-12-02T01:00:00.000Z'),
    },
    {
      order_no: 'CF-REFUND-1', tenant_id: 'tenant-1', plan_id: 'creator', billing_cycle: 'monthly',
      product_name: '创作者', amount: 59, currency: 'CNY', status: 'refunded',
      paid_at: new Date('2026-11-01T02:00:00.000Z'), invoice_requested: false, invoice_info: null,
      created_at: new Date('2026-11-01T01:00:00.000Z'), updated_at: new Date('2026-11-03T01:00:00.000Z'),
    },
    {
      order_no: 'CF-OTHER-1', tenant_id: 'tenant-2', plan_id: 'pro', billing_cycle: 'yearly',
      product_name: '专业版', amount: 990, currency: 'CNY', status: 'paid',
      paid_at: new Date('2026-12-03T02:00:00.000Z'), invoice_requested: false, invoice_info: null,
      created_at: new Date('2026-12-03T01:00:00.000Z'), updated_at: new Date('2026-12-03T02:00:00.000Z'),
    },
  ];
  const tenants = {
    'tenant-1': { name: '=测试工作室' },
    'tenant-2': { name: '=其他工作区' },
  };

  const matchOrder = (row: Record<string, any>, where: Record<string, any> = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);

  return {
    user: {
      findFirst: async ({ where }: any) => {
        const user = users.find((row) =>
          row.id === where.id
          && row.tenant_id === where.tenant_id
          && row.status === where.status
          && where.role.in.includes(row.role),
        );
        return user ? { id: user.id } : null;
      },
    },
    paymentOrder: {
      findMany: async ({ where, orderBy }: any = {}) => {
        let rows = orders.filter((row) => matchOrder(row, where || {}));
        if (orderBy) rows = [...rows].sort((a, b) => +new Date(b.paid_at || b.updated_at) - +new Date(a.paid_at || a.updated_at));
        return rows.map((row) => ({ ...row, tenant: tenants[row.tenant_id as 'tenant-1' | 'tenant-2'] }));
      },
      findFirst: async ({ where }: any) => {
        const row = orders.find((item) => matchOrder(item, where || {}));
        return row ? { ...row } : null;
      },
      findUnique: async ({ where }: any) => {
        const row = orders.find((item) => item.order_no === where.order_no);
        return row ? { ...row, tenant: tenants[row.tenant_id as 'tenant-1' | 'tenant-2'] } : null;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of orders) {
          if (!matchOrder(row, where || {})) continue;
          Object.assign(row, data, { updated_at: new Date() });
          count += 1;
        }
        return { count };
      },
      update: async ({ where, data }: any) => {
        const row = orders.find((item) => item.order_no === where.order_no);
        if (!row) throw new Error('missing order');
        Object.assign(row, data, { updated_at: new Date() });
        return { ...row };
      },
    },
    _orders: orders,
  };
}

describe('数电发票接口', () => {
  let app: INestApplication;
  let db: ReturnType<typeof createInvoiceDb>;
  let me = { id: 'owner-1', tenantId: 'tenant-1', role: 'owner' };

  beforeEach(async () => {
    me = { id: 'owner-1', tenantId: 'tenant-1', role: 'owner' };
    db = createInvoiceDb();
    const moduleRef = await Test.createTestingModule({
      controllers: [InvoiceController, InvoiceAdminController],
      providers: [InvoiceService, { provide: PrismaService, useValue: db }],
    }).overrideGuard(JwtAuthGuard).useValue({
      canActivate: (ctx: ExecutionContext) => {
        ctx.switchToHttp().getRequest().user = { id: me.id, sub: me.id, tenantId: me.tenantId, role: me.role };
        return true;
      },
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const api = () => request(app.getHttpServer());
  const applyBody = {
    title_type: 'enterprise',
    title: '北京示例科技有限公司',
    tax_id: '91110108MA01234567',
    invoice_type: 'electronic_general',
    email: 'finance@example.com',
  };

  it('已支付订单可以提交开票申请', async () => {
    const listed = await api().get('/api/v1/billing/invoice-orders').expect(200);
    expect(listed.body.data.empty).toBe(false);
    expect(listed.body.data.orders.map((row: { order_no: string }) => row.order_no)).toEqual(['CF-PAID-1']);
    expect(listed.body.data.orders[0].invoice_status_label).toBe('未申请');

    const saved = await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send(applyBody).expect(201);
    expect(saved.body.data.invoice_status).toBe('pending');
    expect(saved.body.data.invoice_status_label).toBe('审核中');
    expect(saved.body.data.invoice_info.tax_id).toBe('91110108MA01234567');
  });

  it('未支付、退款和他人订单会被拦截', async () => {
    const unpaid = await api().post('/api/v1/billing/invoice-orders/CF-PENDING-1/invoice').send(applyBody);
    expect(unpaid.status).toBe(400);
    expect(JSON.stringify(unpaid.body)).toContain('只有已支付订单可以申请发票');

    const refunded = await api().post('/api/v1/billing/invoice-orders/CF-REFUND-1/invoice').send(applyBody);
    expect(refunded.status).toBe(400);
    expect(JSON.stringify(refunded.body)).toContain('退款订单不能申请发票');

    const other = await api().post('/api/v1/billing/invoice-orders/CF-OTHER-1/invoice').send(applyBody);
    expect(other.status).toBe(404);
    expect(JSON.stringify(other.body)).toContain('订单不存在或不属于当前账号');
  });

  it('企业税号不合法时拒绝，审核中不能重复提交，驳回后可以重提', async () => {
    const badTax = await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send({ ...applyBody, tax_id: 'abc' });
    expect(badTax.status).toBe(400);
    expect(JSON.stringify(badTax.body)).toContain('纳税人识别号须为 15 至 20 位大写字母或数字');

    await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send(applyBody).expect(201);
    const again = await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send(applyBody);
    expect(again.status).toBe(400);
    expect(JSON.stringify(again.body)).toContain('请勿重复提交');

    const rejected = await api().post('/api/v1/admin/invoices/CF-PAID-1/reject').send({ reject_reason: '抬头与营业执照不一致' }).expect(201);
    expect(rejected.body.data.invoice_status).toBe('rejected');

    const resubmit = await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send({
      ...applyBody,
      title: '北京示例科技有限公司（更正）',
    }).expect(201);
    expect(resubmit.body.data.invoice_status).toBe('pending');
    expect(resubmit.body.data.invoice_info.title).toBe('北京示例科技有限公司（更正）');
  });

  it('管理员可以标记已开具并导出表格，成员不能进入后台', async () => {
    await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send(applyBody).expect(201);

    me = { id: 'member-1', tenantId: 'tenant-1', role: 'member' };
    await api().get('/api/v1/admin/invoices').expect(403);
    await api().get('/api/v1/billing/invoice-orders').expect(403);

    me = { id: 'owner-1', tenantId: 'tenant-1', role: 'owner' };
    const issued = await api().post('/api/v1/admin/invoices/CF-PAID-1/issue').send({
      invoice_number: '24442000000012345678',
      invoice_pdf_url: 'https://example.com/invoice.pdf',
      note: '已发送至接收邮箱',
    }).expect(201);
    expect(issued.body.data.invoice_status).toBe('issued');
    expect(issued.body.data.invoice_info.invoice_number).toBe('24442000000012345678');

    const listed = await api().get('/api/v1/admin/invoices?status=issued').expect(200);
    expect(listed.body.data.total).toBe(1);
    expect(listed.body.data.items[0].order_no).toBe('CF-PAID-1');

    const csv = await api().get('/api/v1/admin/invoices/export?status=issued').expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('24442000000012345678');
    expect(csv.text).toContain('北京示例科技有限公司');
  });

  it('导出时转义以等号开头的工作区名称', async () => {
    db._orders.push({
      order_no: 'CF-INJECT-1', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
      product_name: '专业版', amount: 99, currency: 'CNY', status: 'paid',
      paid_at: new Date('2026-12-04T02:00:00.000Z'), invoice_requested: true,
      invoice_info: {
        title_type: 'personal', title: '李四', tax_id: null, invoice_type: 'electronic_general',
        email: 'li@example.com', status: 'pending', requested_at: '2026-12-04T03:00:00.000Z',
        issued_at: null, invoice_number: null, invoice_pdf_url: null, reject_reason: null, note: null,
        bank_name: null, bank_account: null, address: null, phone: null,
      },
      created_at: new Date('2026-12-04T01:00:00.000Z'), updated_at: new Date('2026-12-04T03:00:00.000Z'),
    });
    const csv = await api().get('/api/v1/admin/invoices/export?status=pending').expect(200);
    expect(csv.text).toContain("'=测试工作室");
    expect(csv.text).not.toContain('CF-OTHER-1');
  });

  it('其他工作区所有者不能查看、导出或处理本工作区的开票申请', async () => {
    await api().post('/api/v1/billing/invoice-orders/CF-PAID-1/invoice').send(applyBody).expect(201);

    me = { id: 'owner-2', tenantId: 'tenant-2', role: 'owner' };
    const listed = await api().get('/api/v1/admin/invoices?status=all').expect(200);
    expect(listed.body.data.items.map((row: { order_no: string }) => row.order_no)).not.toContain('CF-PAID-1');

    const csv = await api().get('/api/v1/admin/invoices/export?status=all').expect(200);
    expect(csv.text).not.toContain('CF-PAID-1');

    const issue = await api().post('/api/v1/admin/invoices/CF-PAID-1/issue').send({
      invoice_number: '24442000000012345678',
    });
    expect(issue.status).toBe(404);

    const reject = await api().post('/api/v1/admin/invoices/CF-PAID-1/reject').send({
      reject_reason: '不应处理其他工作区申请',
    });
    expect(reject.status).toBe(404);
  });

  it('没有已支付订单时返回空列表', async () => {
    db._orders.splice(0, db._orders.length, {
      order_no: 'CF-PENDING-1', tenant_id: 'tenant-1', plan_id: 'pro', billing_cycle: 'monthly',
      product_name: '专业版', amount: 99, currency: 'CNY', status: 'pending',
      paid_at: null, invoice_requested: false, invoice_info: null,
      created_at: new Date(), updated_at: new Date(),
    });
    const listed = await api().get('/api/v1/billing/invoice-orders').expect(200);
    expect(listed.body.data).toEqual({ orders: [], empty: true });
  });
});
