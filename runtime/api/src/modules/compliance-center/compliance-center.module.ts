import { Module } from '@nestjs/common';
import { AIModule } from '../ai/ai.module';
import { ComplianceCenterController } from './compliance-center.controller';
import { ComplianceCenterService } from './compliance-center.service';

@Module({
  imports: [AIModule],
  controllers: [ComplianceCenterController],
  providers: [ComplianceCenterService],
  exports: [ComplianceCenterService],
})
export class ComplianceCenterModule {}
