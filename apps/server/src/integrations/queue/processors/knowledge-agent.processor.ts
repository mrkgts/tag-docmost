import { Logger, OnModuleDestroy } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { QueueJob, QueueName } from '../constants';
import { KnowledgeAgentService } from '../../../core/knowledge-agent/services/knowledge-agent.service';

interface KnowledgeAgentJob {
  sessionId: string;
  workspaceId: string;
}

@Processor(QueueName.KNOWLEDGE_AGENT_QUEUE)
export class KnowledgeAgentProcessor
  extends WorkerHost
  implements OnModuleDestroy
{
  private readonly logger = new Logger(KnowledgeAgentProcessor.name);

  constructor(
    private readonly knowledgeAgentService: KnowledgeAgentService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const { sessionId, workspaceId } = job.data as KnowledgeAgentJob;

    switch (job.name) {
      case QueueJob.KNOWLEDGE_AGENT_ANALYZE:
        await this.knowledgeAgentService.runAnalysis(sessionId, workspaceId);
        break;
      case QueueJob.KNOWLEDGE_AGENT_PROPOSE:
        await this.knowledgeAgentService.runProposal(sessionId, workspaceId);
        break;
      case QueueJob.KNOWLEDGE_AGENT_APPLY:
        await this.knowledgeAgentService.runApply(sessionId, workspaceId);
        break;
      default:
        this.logger.warn(`Unknown knowledge-agent job: ${job.name}`);
        break;
    }
  }

  onModuleDestroy() {
    // WorkerHost cleans up its worker on destroy.
  }
}
