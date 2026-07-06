import { Module } from '@nestjs/common';
import { KnowledgeAgentController } from './knowledge-agent.controller';
import { KnowledgeAgentService } from './services/knowledge-agent.service';
import { KnowledgeAgentRepo } from './repos/knowledge-agent.repo';
import { KnowledgeAgentContextService } from './services/knowledge-agent-context.service';
import { KnowledgeAgentIntakeService } from './services/knowledge-agent-intake.service';
import { BasicKnowledgeAgent } from './services/agent/basic-knowledge-agent';
import { KNOWLEDGE_AGENT } from './services/agent/knowledge-agent.tokens';
import { KnowledgeAgentProcessor } from '../../integrations/queue/processors/knowledge-agent.processor';
import { PageModule } from '../page/page.module';
import { ImportModule } from '../../integrations/import/import.module';
import { AiProviderModule } from '../../integrations/ai/ai-provider.module';

@Module({
  imports: [PageModule, ImportModule, AiProviderModule],
  controllers: [KnowledgeAgentController],
  providers: [
    KnowledgeAgentService,
    KnowledgeAgentRepo,
    KnowledgeAgentContextService,
    KnowledgeAgentIntakeService,
    KnowledgeAgentProcessor,
    BasicKnowledgeAgent,
    // The agent seam: swap this one binding to drop in a smarter agent.
    { provide: KNOWLEDGE_AGENT, useExisting: BasicKnowledgeAgent },
  ],
  exports: [
    KnowledgeAgentService,
    KnowledgeAgentContextService,
    KNOWLEDGE_AGENT,
  ],
})
export class KnowledgeAgentModule {}
