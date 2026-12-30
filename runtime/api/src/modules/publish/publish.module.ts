import { Module } from '@nestjs/common';
import { PublishService } from './publish.service';
import { PublishController } from './publish.controller';
import { PublishHandoffController } from './handoff.controller';
import { QueueModule } from '../../queue/queue.module';
import { TenantModule } from '../tenant/tenant.module';
import { AdapterRegistry } from './adapters/adapter.registry';
import { BilibiliAdapter } from './adapters/bilibili.adapter';
import { DouyinAdapter } from './adapters/douyin.adapter';
import { KuaishouAdapter } from './adapters/kuaishou.adapter';
import { BaijiahaoAdapter } from './adapters/baijiahao.adapter';
import { PublishProcessor } from './publish.processor';
import { DeveloperModule } from '../developer/developer.module';
import { AIModule } from '../ai/ai.module';

const registryProvider = {
  provide: AdapterRegistry,
  inject: [BilibiliAdapter, DouyinAdapter, KuaishouAdapter, BaijiahaoAdapter],
  useFactory: (bilibili: BilibiliAdapter, douyin: DouyinAdapter, kuaishou: KuaishouAdapter, baijiahao: BaijiahaoAdapter) => {
    const registry = new AdapterRegistry();
    registry.register(bilibili);
    registry.register(douyin);
    registry.register(kuaishou);
    registry.register(baijiahao);
    return registry;
  },
};

@Module({
  imports: [QueueModule, TenantModule, DeveloperModule, AIModule],
  providers: [PublishService, PublishProcessor, BilibiliAdapter, DouyinAdapter, KuaishouAdapter, BaijiahaoAdapter, registryProvider],
  controllers: [PublishController, PublishHandoffController],
  exports: [PublishService, AdapterRegistry, BilibiliAdapter, KuaishouAdapter, BaijiahaoAdapter],
})
export class PublishModule {}
