import { KnowledgeRefreshController } from './knowledge-refresh/knowledge-refresh.controller';
import { KnowledgeRefreshService } from './knowledge-refresh/knowledge-refresh.service';
import { Module } from '@nestjs/common';
import { ProvenanceModule } from '../../common/provenance/provenance.module';
import { AIService } from './ai.service';
import { AIController } from './ai.controller';
import { QueueModule } from '../../queue/queue.module';
import { SystemModule } from '../system/system.module';
import { ContentPackController } from './content-pack.controller';
import { ContentPackService } from './content-pack.service';
import { ComplianceService } from './compliance.service';
import { RagPolicyService } from './rag-policy.service';
import { AiAllowanceService } from './ai-allowance.service';
import { ComplianceSourcesController } from './compliance-sources.controller';
import { ComplianceCheckController } from './compliance-check.controller';
import { NativeToneController } from './native-tone.controller';
import { PersonaModule } from '../persona/persona.module';

@Module({
  imports: [QueueModule, SystemModule, ProvenanceModule, PersonaModule],
  providers: [AIService, AiAllowanceService, ContentPackService, ComplianceService, RagPolicyService, KnowledgeRefreshService],
  controllers: [AIController, ContentPackController, ComplianceSourcesController, ComplianceCheckController, KnowledgeRefreshController, NativeToneController],
  exports: [AIService, AiAllowanceService, ContentPackService, RagPolicyService, ComplianceService],
})
export class AIModule {}
