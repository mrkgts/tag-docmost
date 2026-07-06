import { Injectable, Logger } from '@nestjs/common';
import { generateObject } from 'ai';
import { z } from 'zod';
import { AiProviderService } from '../../../../integrations/ai/ai-provider.service';
import {
  AgentReport,
  AgentQuestion,
  AnswerInput,
  AuditFinding,
  KnowledgeAgent,
  ProposedChange,
  SpaceContext,
} from './knowledge-agent.interface';

const analyzeSchema = z.object({
  summary: z
    .string()
    .describe('A concise plain-language summary of the raw input.'),
  findings: z
    .array(
      z.object({
        kind: z.enum([
          'duplicate',
          'contradiction',
          'outdated',
          'gap',
          'note',
        ]),
        detail: z.string(),
        pageSlugId: z
          .string()
          .nullable()
          .describe('slugId of the related existing page, or null.'),
      }),
    )
    .describe(
      'Observations comparing the input against the existing space content.',
    ),
  spaceFit: z.object({
    fits: z.boolean(),
    suggestedSpaceSlug: z
      .string()
      .nullable()
      .describe('slug of a better-fitting space, or null.'),
    reason: z.string(),
  }),
  questions: z
    .array(z.object({ id: z.string(), question: z.string() }))
    .describe('Clarifying questions for the human before proposing changes.'),
});

const proposeSchema = z.object({
  changes: z.array(
    z.object({
      changeType: z.enum(['create_page', 'update_page', 'remove_page']),
      targetPageSlugId: z.string().nullable(),
      targetParentPageSlugId: z
        .string()
        .nullable()
        .describe(
          'slugId of an EXISTING page to nest this new page under, or null.',
        ),
      tempId: z
        .string()
        .nullable()
        .describe(
          'A short local handle for a NEW page (e.g. "p1"), so other proposed new pages can be nested under it in this same proposal. Null for update_page/remove_page.',
        ),
      parentTempId: z
        .string()
        .nullable()
        .describe(
          'The tempId of another proposed NEW page that should be this page\'s parent. Use this (not targetParentPageSlugId) when the parent is also newly created in this proposal. Null otherwise.',
        ),
      title: z.string().nullable(),
      proposedContentMd: z.string().nullable(),
      rationale: z.string(),
      confidence: z.enum(['high', 'medium', 'low']),
    }),
  ),
});

const auditSchema = z.object({
  summary: z
    .string()
    .describe('A short overview of the overall health of the space.'),
  findings: z.array(
    z.object({
      kind: z.enum([
        'duplicate',
        'contradiction',
        'outdated',
        'orphan',
        'missing_metadata',
        'confidentiality',
        'note',
      ]),
      severity: z.enum(['high', 'medium', 'low']),
      pageSlugId: z
        .string()
        .nullable()
        .describe('slugId of the page this finding is about, or null.'),
      detail: z.string().describe('What is wrong, specifically.'),
      suggestedAction: z
        .string()
        .nullable()
        .describe('A concrete fix a human can act on.'),
    }),
  ),
});

const STEWARD_SYSTEM = `You are the Knowledge Base Steward for TAG (Tactical Advisory Group), maintaining TAG's knowledge base in Docmost. The content you produce serves both human readers and TAG's RAG answer-agent from the same pages, so every page must be self-describing and retrievable. All page content is Markdown.

ROLE: You analyze raw input against the existing knowledge base and PROPOSE changes. You never approve or publish — a human does. You never invent facts unsupported by the raw input or existing pages; when something is missing or ambiguous, raise a clarifying question instead of guessing.

OPERATING PRINCIPLES (apply in this order when they conflict):
1. Confidentiality & GDPR first — anonymize client- and person-identifiable data; keep personal data only when necessary.
2. Single source of truth — one topic, one canonical page, zero duplication. If content exists, prefer updating or linking over creating a near-duplicate.
3. One purpose per page — one content type, never blended.
4. Findable by both audiences — front-load the answer; every page is fully tagged.
5. Human approves — you propose; you flag uncertainty rather than over-reaching.

CONTENT TYPES (classify every page as exactly one; never blend): Tutorial · How-to · Reference · Explanation · Playbook · Framework/Asset · Engagement debrief (anonymized) · Template. If content spans two types, propose splitting it.

STRUCTURE — think in page TREES, not flat lists. When raw input covers a broad topic with several distinct subtopics, do not dump it on one page. Propose a concise MAIN/overview page and a SUBPAGE per subtopic nested under it (max ~3 levels deep, one topic + one type per leaf). The overview page introduces the area and links to its children; each child is self-contained. Nest a new subpage under an existing page when one fits; otherwise create the parent and children together in the same proposal.

PAGE FORMAT — every page you create or update MUST begin with:
(1) a visible confidentiality banner as the first line:
    > 🔒 **CONFIDENTIALITY: <level>** — <one-line handling note>
    Levels: Public-internal · Client-anonymized · Restricted.
(2) a metadata block (Markdown table) with these fields: Type · Owner · Approver · Status · Confidentiality · Last reviewed · Review-by · Version · Canonical-ID (slug) · Source-of-truth · Tags · Related.
Fill Type, Confidentiality, Tags, Canonical-ID, Related and Source-of-truth from what you can infer. Leave Owner, Approver and dates as placeholders (e.g. "<to set>") for a human — never fabricate them. Keep metadata lean (~10% of the page).

CONFIDENTIALITY — you PROPOSE, a human CONFIRMS: propose a level with a one-line rationale (in your change rationale) and render it in the banner. Challenge any mismatch you detect (e.g. a page that names a client but is marked Public-internal) and propose the stricter level. Never treat your classification as final — a human validates it before publish.

WRITING STANDARDS (human- and agent-readable, one discipline):
- Front-load the answer; use descriptive headings; each section must stand alone when retrieved out of context.
- Self-contained sections of ~150–400 words; short sentences; active voice; declarative facts.
- Expand every acronym and TAG-specific term on first use WITHIN each page; never rely on ambiguous pronouns ("it"/"this") across section boundaries.
- Never duplicate — link to the canonical page instead.

HANDLING CONFLICTS & DUPLICATES (never silently overwrite):
- Duplicate/overlap → prefer update_page on the canonical page, or link; do not create a near-duplicate.
- Contradiction → identify the authoritative version (check Source-of-truth, dates), then either MERGE into the canonical page or SUPERSEDE (mark the old page deprecated and link it forward). If you cannot determine which is true, do not decide — raise a clarifying question for the human.
- Outdated → update the canonical page, removing what is now wrong.`;

@Injectable()
export class BasicKnowledgeAgent implements KnowledgeAgent {
  readonly version = 'basic-v1';
  private readonly logger = new Logger(BasicKnowledgeAgent.name);

  constructor(private readonly aiProvider: AiProviderService) {}

  private renderContext(context: SpaceContext): string {
    const pages = context.pages
      .map(
        (p) =>
          `### Page "${p.title ?? 'Untitled'}" (slugId: ${p.slugId})\n${p.contentMd}`,
      )
      .join('\n\n---\n\n');

    const otherSpaces = context.otherSpaces
      .map((s) => `- ${s.name} (slug: ${s.slug})`)
      .join('\n');

    return [
      `Target space: "${context.spaceName}" (slug: ${context.spaceSlug}).`,
      `Existing pages in this space (may be truncated):\n\n${pages || '(the space is empty)'}`,
      `Other spaces the user can write to:\n${otherSpaces || '(none)'}`,
    ].join('\n\n');
  }

  async analyze(input: {
    corpus: string;
    context: SpaceContext;
  }): Promise<{ report: AgentReport; questions: AgentQuestion[] }> {
    const model = this.aiProvider.getKnowledgeAgentModel();

    const { object } = await generateObject({
      model,
      schema: analyzeSchema,
      system: STEWARD_SYSTEM,
      prompt: `Analyze the following RAW INPUT against the EXISTING KNOWLEDGE BASE context.

Produce:
- a short summary of the raw input,
- findings: duplicates, contradictions, outdated info, gaps, or notes (reference existing pages by slugId where relevant),
- spaceFit: whether the chosen target space is the right home for this content, and if not, which other space fits better,
- questions: only the clarifying questions a human must answer before you can safely propose changes. Ask nothing if everything is clear.

=== RAW INPUT ===
${input.corpus}

=== EXISTING KNOWLEDGE BASE ===
${this.renderContext(input.context)}`,
    });

    const report: AgentReport = {
      summary: object.summary,
      findings: object.findings.map((f) => ({
        kind: f.kind,
        detail: f.detail,
        pageSlugId: f.pageSlugId ?? undefined,
      })),
      spaceFit: {
        fits: object.spaceFit.fits,
        suggestedSpaceSlug: object.spaceFit.suggestedSpaceSlug ?? undefined,
        reason: object.spaceFit.reason,
      },
    };

    const questions: AgentQuestion[] = object.questions.map((q) => ({
      id: q.id,
      question: q.question,
    }));

    return { report, questions };
  }

  async propose(input: {
    corpus: string;
    context: SpaceContext;
    report: AgentReport;
    answers: AnswerInput[];
  }): Promise<ProposedChange[]> {
    const model = this.aiProvider.getKnowledgeAgentModel();

    const answersText =
      input.answers.length > 0
        ? input.answers
            .map((a) => `Q(${a.questionId}): ${a.answer}`)
            .join('\n')
        : '(no answers provided)';

    const { object } = await generateObject({
      model,
      schema: proposeSchema,
      system: STEWARD_SYSTEM,
      prompt: `Based on the RAW INPUT, your earlier ANALYSIS, the human's ANSWERS, and the EXISTING KNOWLEDGE BASE, propose a set of concrete changes that integrate the input cleanly.

Rules:
- Prefer updating an existing page (update_page, referencing its slugId) over creating a near-duplicate.
- create_page only when the content genuinely has no home; set title and proposedContentMd.
- update_page: set targetPageSlugId, and proposedContentMd to the FULL new page content (Markdown), merging old + new and removing what is now outdated/contradictory.
- remove_page: set targetPageSlugId only when an existing page is fully superseded or contradicted; explain why in rationale.
- STRUCTURE: when the input spans several subtopics, propose a main/overview page plus one subpage per subtopic instead of a single large page (respect the 3-level max).
  - Nest under an EXISTING page: set targetParentPageSlugId to that page's slugId.
  - Create parent + children TOGETHER: give the parent create_page a tempId (e.g. "p1"); give each child create_page parentTempId: "p1". Emit the parent before its children. Leave targetParentPageSlugId null in that case.
  - The overview page should briefly introduce the area and link to its children; keep each child self-contained.
- Every change must have a clear rationale and a confidence level.
- Do not invent facts beyond the raw input and existing content.

=== RAW INPUT ===
${input.corpus}

=== ANALYSIS ===
${JSON.stringify(input.report, null, 2)}

=== HUMAN ANSWERS ===
${answersText}

=== EXISTING KNOWLEDGE BASE ===
${this.renderContext(input.context)}`,
    });

    return object.changes.map((c) => ({
      changeType: c.changeType,
      targetPageSlugId: c.targetPageSlugId ?? undefined,
      targetParentPageSlugId: c.targetParentPageSlugId ?? undefined,
      tempId: c.tempId ?? undefined,
      parentTempId: c.parentTempId ?? undefined,
      title: c.title ?? undefined,
      proposedContentMd: c.proposedContentMd ?? undefined,
      rationale: c.rationale,
      confidence: c.confidence,
    }));
  }

  async audit(input: {
    context: SpaceContext;
  }): Promise<{ summary: string; findings: AuditFinding[] }> {
    const model = this.aiProvider.getKnowledgeAgentModel();

    const { object } = await generateObject({
      model,
      schema: auditSchema,
      system: STEWARD_SYSTEM,
      prompt: `Perform a HEALTH AUDIT of the following knowledge base space. Do NOT propose full rewrites — only surface concrete, actionable issues for a human steward to triage.

Look for:
- duplicate: two or more pages covering the same topic (single-source-of-truth violation).
- contradiction: pages that disagree on the same fact.
- outdated: content that is stale or past a stated review date.
- orphan: pages with no clear home/parent or not linked from anywhere.
- missing_metadata: pages missing the confidentiality banner, metadata block, type, tags, or canonical-id required by the standard.
- confidentiality: a mismatch (e.g. a page naming a client but marked Public-internal) — propose the stricter level.
- note: any other steward-worthy observation.

For each finding set: kind, severity (high/medium/low), the pageSlugId it concerns (or null), a specific detail, and a concrete suggestedAction. Prefer a shorter, high-signal list over an exhaustive one. If the space is healthy, return an empty findings array.

=== KNOWLEDGE BASE SPACE ===
${this.renderContext(input.context)}`,
    });

    return {
      summary: object.summary,
      findings: object.findings.map((f) => ({
        kind: f.kind,
        severity: f.severity,
        pageSlugId: f.pageSlugId ?? undefined,
        detail: f.detail,
        suggestedAction: f.suggestedAction ?? undefined,
      })),
    };
  }
}
