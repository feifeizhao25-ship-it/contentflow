import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { DomesticOnlyGuard } from '../library/domestic-only.guard';
import { ApplyInvoiceDto } from './dto/invoice.dto';
import { InvoiceService, type InvoiceActor } from './invoice.service';

@ApiTags('billing')
@ApiBearerAuth()
@UseGuards(DomesticOnlyGuard, JwtAuthGuard)
@Controller('billing')
export class InvoiceController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get('invoice-orders')
  @ApiOperation({ summary: '查询当前工作区可开票的已支付订单及开票状态' })
  list(@Request() req: { user?: InvoiceActor }) {
    return this.invoices.listUserOrders(req.user);
  }

  @Post('invoice-orders/:orderNo/invoice')
  @ApiOperation({ summary: '提交或在驳回后重新提交数电发票申请' })
  apply(
    @Request() req: { user?: InvoiceActor },
    @Param('orderNo') orderNo: string,
    @Body() body: ApplyInvoiceDto,
  ) {
    return this.invoices.apply(req.user, orderNo, body);
  }
}
