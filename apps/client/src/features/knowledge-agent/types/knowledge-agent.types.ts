export type KnowledgeAgentStatus =
  | "intake"
  | "analyzing"
  | "awaiting_questions"
  | "proposing"
  | "awaiting_review"
  | "applying"
  | "applied"
  | "failed";

export interface AgentFinding {
  kind: "duplicate" | "contradiction" | "outdated" | "gap" | "note";
  detail: string;
  pageSlugId?: string;
}

export interface AgentSpaceFit {
  fits: boolean;
  suggestedSpaceSlug?: string;
  reason: string;
}

export interface AgentReport {
  summary: string;
  findings: AgentFinding[];
  spaceFit: AgentSpaceFit;
}

export interface AgentQuestion {
  id: string;
  question: string;
}

export interface IKnowledgeAgentSession {
  id: string;
  workspaceId: string;
  spaceId: string;
  creatorId: string;
  status: KnowledgeAgentStatus;
  title: string | null;
  inputText: string | null;
  inputFiles: { fileName: string; fileExt: string; charCount: number }[] | null;
  report: AgentReport | null;
  questions: AgentQuestion[] | null;
  answers: { questionId: string; answer: string }[] | null;
  agentVersion: string | null;
  error: string | null;
  approvalStatus: "not_required" | "pending" | "approved" | "rejected";
  reviewerId: string | null;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ChangeType = "create_page" | "update_page" | "remove_page";
export type ChangeDecision = "pending" | "accepted" | "declined";

export interface IKnowledgeAgentChange {
  id: string;
  sessionId: string;
  spaceId: string;
  changeType: ChangeType;
  targetPageId: string | null;
  targetParentPageId: string | null;
  title: string | null;
  proposedContentMd: string | null;
  originalContentMd: string | null;
  rationale: string | null;
  confidence: "high" | "medium" | "low" | null;
  decision: ChangeDecision;
  wasEdited: boolean;
  applyStatus: "applied" | "apply_failed" | null;
  appliedPageId: string | null;
  applyError: string | null;
}

export interface IChangePreview {
  title: string | null;
  contentJson: any;
  previousContentJson: any | null;
}
