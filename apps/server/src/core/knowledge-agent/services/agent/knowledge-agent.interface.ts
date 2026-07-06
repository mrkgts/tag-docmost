/**
 * The Knowledge Agent seam.
 *
 * The orchestrator, controller, DB and UI all depend only on these types.
 * Swapping in a smarter agent later means binding a different implementation
 * to the KNOWLEDGE_AGENT token — no other code changes.
 */

export type FindingKind =
  | 'duplicate'
  | 'contradiction'
  | 'outdated'
  | 'gap'
  | 'note';

export interface AgentFinding {
  kind: FindingKind;
  detail: string;
  // slugId of an existing page this finding relates to, when applicable
  pageSlugId?: string;
}

export interface AgentSpaceFit {
  fits: boolean;
  // slugId of a space the agent thinks fits better (if any)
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

export type ProposedChangeType = 'create_page' | 'update_page' | 'remove_page';

export interface ProposedChange {
  changeType: ProposedChangeType;
  // slugId of the existing page to update/remove (omit for create_page)
  targetPageSlugId?: string;
  // slugId of an EXISTING parent page for a new page (optional)
  targetParentPageSlugId?: string;
  // local handle for THIS newly created page, so other proposed new pages can
  // nest under it in the same proposal (resolved to a real id at apply time)
  tempId?: string;
  // tempId of another proposed new page that should be this page's parent
  // (use this instead of targetParentPageSlugId when the parent is also new)
  parentTempId?: string;
  title?: string;
  // proposed full page content as markdown (for create_page / update_page)
  proposedContentMd?: string;
  rationale: string;
  confidence?: 'high' | 'medium' | 'low';
}

export interface SpaceContextPage {
  slugId: string;
  title: string | null;
  contentMd: string;
}

export interface SpaceContext {
  spaceId: string;
  spaceSlug: string;
  spaceName: string;
  pages: SpaceContextPage[];
  otherSpaces: { slug: string; name: string }[];
}

export interface AnswerInput {
  questionId: string;
  answer: string;
}

export type AuditFindingKind =
  | 'duplicate'
  | 'contradiction'
  | 'outdated'
  | 'orphan'
  | 'missing_metadata'
  | 'confidentiality'
  | 'note';

export interface AuditFinding {
  kind: AuditFindingKind;
  severity: 'high' | 'medium' | 'low';
  // slugId of the page the finding is about, when applicable
  pageSlugId?: string;
  detail: string;
  // a concrete recommended fix a human can act on
  suggestedAction?: string;
}

export interface KnowledgeAgent {
  readonly version: string;

  analyze(input: {
    corpus: string;
    context: SpaceContext;
  }): Promise<{ report: AgentReport; questions: AgentQuestion[] }>;

  propose(input: {
    corpus: string;
    context: SpaceContext;
    report: AgentReport;
    answers: AnswerInput[];
  }): Promise<ProposedChange[]>;

  /** Proactively review an existing space's content for health issues. */
  audit(input: {
    context: SpaceContext;
  }): Promise<{ summary: string; findings: AuditFinding[] }>;
}
