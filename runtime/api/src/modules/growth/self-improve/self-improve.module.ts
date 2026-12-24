import { Module } from '@nestjs/common';
import { SelfImproveService } from './self-improve.service';
import { EvolutionService } from './evolution.service';
import { EvolutionController } from './evolution.controller';

/** 依赖 SystemModule 里的 ScheduleModule.forRoot()（全局），本模块只注册定时服务。 */
@Module({
  providers: [SelfImproveService, EvolutionService],
  controllers: [EvolutionController],
  exports: [SelfImproveService, EvolutionService],
})
export class SelfImproveModule {}
