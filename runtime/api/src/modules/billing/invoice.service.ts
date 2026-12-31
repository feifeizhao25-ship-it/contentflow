import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  InvoiceValidationError,
  assertCanSubmitInvoice,
  buildPendingInvoiceInfo,
  invoiceRowsToCsv,
  invoiceStatusOf,
  normalizeInvoicePaging,
  parseAdminStatusFilter,
  presentAdminInvoiceRow,
  presentUserInvoiceOrder,
  readInvoiceInfo,
  validateInvoiceApply,
  validateIssueInput,
  validateRejectReason,
  type InvoiceApplyInput,
} from './invoice';

const ADMIN_ROLES = ['owner', 'admin'] as const;

export interface InvoiceActor {
  sub?: string;
  tenantId?: string;
}

@Injectable()
export class InvoiceService {
  constructor(private readonly prisma: PrismaService) {}

  async listUserOrders(actor: InvoiceActor | undefined) {
    const { tenantId } = await this.requireBillingManager(actor);
    const orders = await this.prisma.paymentOrder.findMany({
      where: { tenant_id: tenantId, status: 'paid' },
      orderBy: [{ paid_at: 'desc' }, { created_at: 'desc' }],
    });
    return {
      orders: orders.map(presentUserInvoiceOrder),
      empty: orders.length === 0,
    };
  }

  async apply(actor: InvoiceActor | undefined, orderNo: string, body: InvoiceApplyInput) {
    const { tenantId } = await this.requireBillingManager(actor);
    const order = await this.findTenantOrder(tenantId, orderNo);
    try {
      assertCanSubmitInvoice(order);
    } catch (error) {
      this.rethrowValidation(error);
    }
    let fields;
    try {
      fields = validateInvoiceApply(body);
    } catch (error) {
      this.rethrowValidation(error);
    }
    const invoiceInfo = buildPendingInvoiceInfo(fields);
    const updated = await this.prisma.paymentOrder.updateMany({
      where: {
        order_no: order.order_no,
        tenant_id: tenantId,
        status: 'paid',
      },
      data: {
        invoice_requested: true,
        invoice_info: invoiceInfo as unknown as Prisma.InputJsonValue,
      },
    });
    if (updated.count !== 1) throw new ConflictException('订单状态已变化，请刷新后重试');
    const saved = await this.findTenantOrder(tenantId, order.order_no);
    if (invoiceStatusOf(saved) !== 'pending') {
      throw new ConflictException('开票申请没有保存成功，请刷新后重试');
    }
    return presentUserInvoiceOrder(saved);
  }

  async listAdmin(actor: InvoiceActor | undefined, query: { status?: unknown; page?: unknown; pageSize?: unknown }) {
    const { tenantId } = await this.requireAdmin(actor);
    let status: ReturnType<typeof parseAdminStatusFilter>;
    try {
      status = parseAdminStatusFilter(query.status);
    } catch (error) {
      this.rethrowValidation(error);
    }
    const paging = normalizeInvoicePaging(query.page, query.pageSize);
    const allRows = await this.loadAdminRows(tenantId, 'all');
    const rows = status === 'all' ? allRows : allRows.filter((row) => row.invoice_status === status);
    const start = (paging.page - 1) * paging.pageSize;
    return {
      items: rows.slice(start, start + paging.pageSize),
      page: paging.page,
      pageSize: paging.pageSize,
      total: rows.length,
      counts: {
        pending: allRows.filter((row) => row.invoice_status === 'pending').length,
        issued: allRows.filter((row) => row.invoice_status === 'issued').length,
        rejected: allRows.filter((row) => row.invoice_status === 'rejected').length,
      },
    };
  }

  async exportAdminCsv(actor: InvoiceActor | undefined, statusQuery: unknown) {
    const { tenantId } = await this.requireAdmin(actor);
    let status: ReturnType<typeof parseAdminStatusFilter>;
    try {
      status = parseAdminStatusFilter(statusQuery);
    } catch (error) {
      this.rethrowValidation(error);
    }
    const rows = await this.loadAdminRows(tenantId, status);
    return invoiceRowsToCsv(rows);
  }

  async issue(
    actor: InvoiceActor | undefined,
    orderNo: string,
    body: { invoice_number?: unknown; invoice_pdf_url?: unknown; note?: unknown },
  ) {
    const { tenantId } = await this.requireAdmin(actor);
    const order = await this.findRequestedOrder(tenantId, orderNo);
    const current = readInvoiceInfo(order.invoice_info);
    if (!current || current.status !== 'pending') {
      throw new BadRequestException('只有审核中的申请可以标记为已开具');
    }
    if (order.status !== 'paid') throw new BadRequestException('只有已支付订单可以开具发票');
    let issued;
    try {
      issued = validateIssueInput(body);
    } catch (error) {
      this.rethrowValidation(error);
    }
    const next = {
      ...current,
      status: 'issued' as const,
      issued_at: new Date().toISOString(),
      invoice_number: issued.invoice_number,
      invoice_pdf_url: issued.invoice_pdf_url,
      reject_reason: null,
      note: issued.note ?? current.note,
    };
    await this.prisma.paymentOrder.update({
      where: { order_no: order.order_no },
      data: {
        invoice_requested: true,
        invoice_info: next as unknown as Prisma.InputJsonValue,
      },
    });
    const saved = await this.prisma.paymentOrder.findUnique({
      where: { order_no: order.order_no },
      include: { tenant: { select: { name: true } } },
    });
    return presentAdminInvoiceRow(saved);
  }

  async reject(actor: InvoiceActor | undefined, orderNo: string, body: { reject_reason?: unknown }) {
    const { tenantId } = await this.requireAdmin(actor);
    const order = await this.findRequestedOrder(tenantId, orderNo);
    const current = readInvoiceInfo(order.invoice_info);
    if (!current || current.status !== 'pending') {
      throw new BadRequestException('只有审核中的申请可以驳回');
    }
    let reason: string;
    try {
      reason = validateRejectReason(body?.reject_reason);
    } catch (error) {
      this.rethrowValidation(error);
    }
    const next = {
      ...current,
      status: 'rejected' as const,
      issued_at: null,
      invoice_number: null,
      invoice_pdf_url: null,
      reject_reason: reason,
    };
    await this.prisma.paymentOrder.update({
      where: { order_no: order.order_no },
      data: {
        invoice_requested: true,
        invoice_info: next as unknown as Prisma.InputJsonValue,
      },
    });
    const saved = await this.prisma.paymentOrder.findUnique({
      where: { order_no: order.order_no },
      include: { tenant: { select: { name: true } } },
    });
    return presentAdminInvoiceRow(saved);
  }

  private async loadAdminRows(tenantId: string, status: ReturnType<typeof parseAdminStatusFilter>) {
    const orders = await this.prisma.paymentOrder.findMany({
      where: { tenant_id: tenantId, invoice_requested: true },
      include: { tenant: { select: { name: true } } },
      orderBy: [{ updated_at: 'desc' }, { created_at: 'desc' }],
    });
    return orders
      .map(presentAdminInvoiceRow)
      .filter((row) => status === 'all' || row.invoice_status === status);
  }

  private async findTenantOrder(tenantId: string, orderNo: string) {
    const normalized = String(orderNo || '').trim();
    if (!normalized) throw new BadRequestException('请提供订单号');
    const order = await this.prisma.paymentOrder.findFirst({
      where: { order_no: normalized, tenant_id: tenantId },
    });
    if (!order) throw new NotFoundException('订单不存在或不属于当前账号');
    return order;
  }

  private async findRequestedOrder(tenantId: string, orderNo: string) {
    const normalized = String(orderNo || '').trim();
    if (!normalized) throw new BadRequestException('请提供订单号');
    const order = await this.prisma.paymentOrder.findFirst({
      where: { order_no: normalized, tenant_id: tenantId },
      include: { tenant: { select: { name: true } } },
    });
    if (!order || !order.invoice_requested) throw new NotFoundException('没有这条开票申请');
    if (invoiceStatusOf(order) === 'none') throw new NotFoundException('没有这条开票申请');
    return order;
  }

  private async requireBillingManager(actor: InvoiceActor | undefined) {
    const userId = actor?.sub;
    const tenantId = actor?.tenantId;
    if (typeof userId !== 'string' || !userId || typeof tenantId !== 'string' || !tenantId) {
      throw new ForbiddenException('当前账号无权管理工作区账单');
    }
    const manager = await this.prisma.user.findFirst({
      where: { id: userId, tenant_id: tenantId, status: 'active', role: { in: [...ADMIN_ROLES] } },
      select: { id: true },
    });
    if (!manager) throw new ForbiddenException('仅工作区所有者或管理员可以申请发票');
    return { userId: manager.id, tenantId };
  }

  private async requireAdmin(actor: InvoiceActor | undefined) {
    const userId = actor?.sub;
    const tenantId = actor?.tenantId;
    if (typeof userId !== 'string' || !userId || typeof tenantId !== 'string' || !tenantId) {
      throw new ForbiddenException('没有访问权限。只有工作区所有者或管理员可以处理开票申请。');
    }
    const manager = await this.prisma.user.findFirst({
      where: { id: userId, tenant_id: tenantId, status: 'active', role: { in: [...ADMIN_ROLES] } },
      select: { id: true },
    });
    if (!manager) {
      throw new ForbiddenException('没有访问权限。只有工作区所有者或管理员可以处理开票申请。');
    }
    return { userId: manager.id, tenantId };
  }

  private rethrowValidation(error: unknown): never {
    if (error instanceof InvoiceValidationError) throw new BadRequestException(error.message);
    throw error;
  }
}
