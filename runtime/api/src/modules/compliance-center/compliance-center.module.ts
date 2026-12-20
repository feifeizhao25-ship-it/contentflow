import { Module } from '@nestjs/common';
import { ComplianceCenterController } from './compliance-center.controller';
import { ComplianceCenterService } from './compliance-center.service';

@Module({
  controllers: [ComplianceCenterController],
  providers: [ComplianceCenterService],
  exports: [ComplianceCenterService],
})
export class ComplianceCenterModule {}
