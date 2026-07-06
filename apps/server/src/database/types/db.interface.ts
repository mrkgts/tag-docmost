import { DB } from '@docmost/db/types/db';
import { PageEmbeddings } from '@docmost/db/types/embeddings.types';
import {
  KnowledgeAgentSessions,
  KnowledgeAgentChanges,
} from '@docmost/db/types/knowledge-agent.types';
import {
  KbAuditRuns,
  KbAuditFindings,
  KbKnowledgeGaps,
} from '@docmost/db/types/steward.types';

export interface DbInterface extends DB {
  pageEmbeddings: PageEmbeddings;
  knowledgeAgentSessions: KnowledgeAgentSessions;
  knowledgeAgentChanges: KnowledgeAgentChanges;
  kbAuditRuns: KbAuditRuns;
  kbAuditFindings: KbAuditFindings;
  kbKnowledgeGaps: KbKnowledgeGaps;
}
