import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ExtensionController } from './extension.controller';
import { ExtensionMetricsService } from './extension-metrics.service';

@Module({
  imports: [AnalyticsModule],
  controllers: [ExtensionController],
  providers: [ExtensionMetricsService],
})
export class ExtensionModule {}
