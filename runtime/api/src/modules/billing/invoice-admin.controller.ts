import { Body, Controller, Get, Param, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DomesticOnlyGuard } from '../library/domestic-only.guard';
import { IssueInvoiceDto, RejectInvoiceDto } from './dto/invoice.dto';
import { InvoiceService, type InvoiceActor } from './invoice.service';

@ApiTags('admin-invoices')
@ApiBearerAuth()
@UseGuards(DomesticOnlyGuard, JwtAuthGuard)
@Controller('admin/invoices')
export class InvoiceAdminController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get()
  @ApiOperation({ summary: '分页查看开票申请，可按待开票、已开具、已驳回筛选' })
  list(
    @Request() req: { user?: InvoiceActor },
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.invoices.listAdmin(req.user, { status, page, pageSize });
  }

  @Get('export')
  @ApiOperation({ summary: '导出开票申请表格，便于财务在电子税务局开具数电发票' })
  async exportCsv(
    @Request() req: { user?: InvoiceActor },
    @Res() res: Response,
    @Query('status') status?: string,
  ) {
    const csv = await this.invoices.exportAdminCsv(req.user, status);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="invoice-requests.csv"; filename*=UTF-8\'\'%E5%BC%80%E7%A5%A8%E7%94%B3%E8%AF%B7.csv',
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(csv);
  }

  @Post(':orderNo/issue')
  @ApiOperation({ summary: '标记发票已开具，并回填发票号码与数电发票链接' })
  issue(
    @Request() req: { user?: InvoiceActor },
    @Param('orderNo') orderNo: string,
    @Body() body: IssueInvoiceDto,
  ) {
    return this.invoices.issue(req.user, orderNo, body);
  }

  @Post(':orderNo/reject')
  @ApiOperation({ summary: '驳回开票申请并填写中文原因' })
  reject(
    @Request() req: { user?: InvoiceActor },
    @Param('orderNo') orderNo: string,
    @Body() body: RejectInvoiceDto,
  ) {
    return this.invoices.reject(req.user, orderNo, body);
  }
}
