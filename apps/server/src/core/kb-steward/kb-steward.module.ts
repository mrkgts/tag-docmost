import { Module } from '@nestjs/common';
import { KbStewardController } from './kb-steward.controller';
import { KbAuditService } from './services/kb-audit.service';
import { KbAuditRepo } from './repos/kb-audit.repo';
import { KnowledgeAgentModule } from '../knowledge-agent/knowledge-agent.module';

@Module({
  imports: [KnowledgeAgentModule],
  controllers: [KbStewardController],
  providers: [KbAuditService, KbAuditRepo],
  exports: [KbAuditService],
})
export class KbStewardModule {}
