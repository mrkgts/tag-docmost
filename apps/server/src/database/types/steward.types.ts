import { Timestamp, Generated } from '@docmost/db/types/db';

// Steward Rounds (proactive KB health audit) + Knowledge-Gap backlog.
// Declared manually, mirroring knowledge-agent.types.ts.

export interface KbAuditRuns {
  id: Generated<string>;
  workspaceId: string;
  spaceId: string;
  creatorId: string;
  // running | completed | failed
  status: Generated<string>;
  summary: string | null;
  findingsCount: Generated<number>;
  error: string | null;
  createdAt: Generated<Timestamp>;
  updatedAt: Generated<Timestamp>;
}

export interface KbAuditFindings {
  id: Generated<string>;
  runId: string;
  workspaceId: string;
  spaceId: string;
  pageId: string | null;
  pageSlugId: string | null;
  // duplicate | contradiction | outdated | orphan | missing_metadata |
  // confidentiality | note
  kind: string;
  // high | medium | low
  severity: string;
  detail: string;
  suggestedAction: string | null;
  // open | dismissed | resolved
  status: Generated<string>;
  createdAt: Generated<Timestamp>;
  updatedAt: Generated<Timestamp>;
}

export interface KbKnowledgeGaps {
  id: Generated<string>;
  workspaceId: string;
  spaceId: string | null;
  creatorId: string | null;
  question: string;
  // qa_miss | manual
  source: Generated<string>;
  // open | triaged | resolved | dismissed
  status: Generated<string>;
  note: string | null;
  sessionId: string | null;
  createdAt: Generated<Timestamp>;
  updatedAt: Generated<Timestamp>;
}
