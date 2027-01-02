import { Module } from '@nestjs/common';
import { CagHotCacheService } from './cag-cache.service';
import { EvolutionController } from './evolution.controller';
import { HybridRagService } from './hybrid-rag.service';
import { PawlGuardService } from './pawl-guard.service';
import { SelfEvolutionSchedulerService } from './self-evolution.scheduler';
import { VipMemoryService } from './vip-memory.service';

@Module({
  controllers: [EvolutionController],
  providers: [
    CagHotCacheService,
    HybridRagService,
    PawlGuardService,
    SelfEvolutionSchedulerService,
    VipMemoryService,
  ],
  exports: [
    CagHotCacheService,
    HybridRagService,
    PawlGuardService,
    SelfEvolutionSchedulerService,
    VipMemoryService,
  ],
})
export class EvolutionModule {}
