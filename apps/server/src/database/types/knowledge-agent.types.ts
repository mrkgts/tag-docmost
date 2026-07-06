import { Json, Timestamp, Generated } from '@docmost/db/types/db';

// Knowledge Agent — table interfaces are declared manually (rather than via
// kysely-codegen) so the feature type-checks without a live-DB codegen step,
// mirroring how PageEmbeddings is wired into DbInterface.

export interface KnowledgeAgentSessions {
  id: Generated<string>;
  workspaceId: string;
  spaceId: string;
  creatorId: string;
  status: Generated<string>;
  title: string | null;
  inputText: string | null;
  inputFiles: Json | null;
  report: Json | null;
  questions: Json | null;
  answers: Json | null;
  agentVersion: string | null;
  error: string | null;
  // Maker-checker approval (optional second-person sign-off before apply).
  // not_required | pending | approved | rejected
  approvalStatus: Generated<string>;
  reviewerId: string | null;
  reviewNote: string | null;
  submittedAt: Timestamp | null;
  reviewedAt: Timestamp | null;
  createdAt: Generated<Timestamp>;
  updatedAt: Generated<Timestamp>;
}

export interface KnowledgeAgentChanges {
  id: Generated<string>;
  sessionId: string;
  workspaceId: string;
  spaceId: string;
  changeType: string;
  targetPageId: string | null;
  targetParentPageId: string | null;
  // local handle for a newly created page, so sibling proposals can nest under it
  tempId: string | null;
  // tempId of another newly created page that should be this page's parent
  parentTempId: string | null;
  title: string | null;
  proposedContentMd: string | null;
  originalContentMd: string | null;
  rationale: string | null;
  confidence: string | null;
  decision: Generated<string>;
  wasEdited: Generated<boolean>;
  applyStatus: string | null;
  appliedPageId: string | null;
  applyError: string | null;
  sortOrder: Generated<number>;
  createdAt: Generated<Timestamp>;
  updatedAt: Generated<Timestamp>;
}
