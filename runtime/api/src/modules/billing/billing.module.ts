import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { InvoiceAdminController } from './invoice-admin.controller';
import { InvoiceController } from './invoice.controller';
import { InvoiceService } from './invoice.service';

// PrismaService 由 @Global 的 DatabaseModule 提供，无需在此显式 imports
@Module({
  controllers: [BillingController, InvoiceController, InvoiceAdminController],
  providers: [BillingService, InvoiceService],
  exports: [BillingService, InvoiceService],
})
export class BillingModule {}
