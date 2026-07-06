import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { QueueJob, QueueName } from '../../../integrations/queue/constants';
import { PageService } from '../../page/services/page.service';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import {
  KnowledgeAgentChange,
  KnowledgeAgentSession,
  User,
} from '@docmost/db/types/entity.types';
import { jsonToMarkdown } from '../../../collaboration/collaboration.util';
import { KnowledgeAgentRepo } from '../repos/knowledge-agent.repo';
import { KnowledgeAgentContextService } from './knowledge-agent-context.service';
import {
  ExtractedFile,
  KnowledgeAgentIntakeService,
} from './knowledge-agent-intake.service';
import { KNOWLEDGE_AGENT } from './agent/knowledge-agent.tokens';
import {
  AgentQuestion,
  AgentReport,
  AnswerInput,
  KnowledgeAgent,
  ProposedChange,
} from './agent/knowledge-agent.interface';
import SpaceAbilityFactory from '../../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../../casl/interfaces/space-ability.type';

@Injectable()
export class KnowledgeAgentService {
  private readonly logger = new Logger(KnowledgeAgentService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    @InjectQueue(QueueName.KNOWLEDGE_AGENT_QUEUE)
    private readonly aiQueue: Queue,
    @Inject(KNOWLEDGE_AGENT) private readonly agent: KnowledgeAgent,
    private readonly repo: KnowledgeAgentRepo,
    private readonly contextService: KnowledgeAgentContextService,
    private readonly intakeService: KnowledgeAgentIntakeService,
    private readonly pageService: PageService,
    private readonly pageRepo: PageRepo,
    private readonly spaceAbility: SpaceAbilityFactory,
  ) {}

  /**
   * Re-derive the acting user's CASL ability for a space and assert they may
   * edit pages there. Called at apply time (not just controller time) so that
   * a permission revoked after the session was queued cannot be exercised.
   */
  private async assertActingCanEdit(
    user: User,
    spaceId: string,
  ): Promise<void> {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page)) {
      throw new Error(
        'Acting user no longer has edit permission on the target space',
      );
    }
  }

  // ---- lifecycle entry points (controller) ----

  async createSession(params: {
    workspaceId: string;
    spaceId: string;
    creatorId: string;
    pasteText: string | null;
    files: ExtractedFile[];
    title?: string;
  }): Promise<KnowledgeAgentSession> {
    const session = await this.repo.insertSession({
      workspaceId: params.workspaceId,
      spaceId: params.spaceId,
      creatorId: params.creatorId,
      status: 'analyzing',
      title: params.title ?? null,
      inputText: params.pasteText,
      inputFiles: params.files as any,
      agentVersion: this.agent.version,
    });

    await this.aiQueue.add(QueueJob.KNOWLEDGE_AGENT_ANALYZE, {
      sessionId: session.id,
      workspaceId: params.workspaceId,
    });

    return session;
  }

  async getSessionInfo(
    sessionId: string,
    workspaceId: string,
  ): Promise<{
    session: KnowledgeAgentSession;
    changes: KnowledgeAgentChange[];
  }> {
    const session = await this.requireSession(sessionId, workspaceId);
    const changes = await this.repo.listChangesForSession(sessionId);
    return { session, changes };
  }

  async listSessions(workspaceId: string, userId: string, limit?: number) {
    return this.repo.listSessionsForUser(workspaceId, userId, limit);
  }

  async deleteSession(sessionId: string, workspaceId: string) {
    await this.requireSession(sessionId, workspaceId);
    await this.repo.deleteSession(sessionId, workspaceId);
  }

  async submitAnswers(params: {
    sessionId: string;
    workspaceId: string;
    answers: AnswerInput[];
    confirmedSpaceId?: string;
  }): Promise<KnowledgeAgentSession> {
    const session = await this.requireSession(
      params.sessionId,
      params.workspaceId,
    );

    const spaceId = params.confirmedSpaceId ?? session.spaceId;

    await this.repo.updateSession(
      {
        spaceId,
        answers: params.answers as any,
        status: 'proposing',
        error: null,
      },
      session.id,
    );

    await this.aiQueue.add(QueueJob.KNOWLEDGE_AGENT_PROPOSE, {
      sessionId: session.id,
      workspaceId: params.workspaceId,
    });

    return this.requireSession(params.sessionId, params.workspaceId);
  }

  async editChange(params: {
    sessionId: string;
    workspaceId: string;
    changeId: string;
    title?: string;
    proposedContentMd?: string;
    targetParentPageId?: string;
  }): Promise<KnowledgeAgentChange> {
    await this.requireSession(params.sessionId, params.workspaceId);
    const change = await this.repo.findChangeById(
      params.changeId,
      params.sessionId,
    );
    if (!change) throw new NotFoundException('Change not found');

    await this.repo.updateChange(
      {
        title: params.title ?? change.title,
        proposedContentMd:
          params.proposedContentMd ?? change.proposedContentMd,
        targetParentPageId:
          params.targetParentPageId ?? change.targetParentPageId,
        wasEdited: true,
      },
      params.changeId,
      params.sessionId,
    );

    return this.repo.findChangeById(params.changeId, params.sessionId);
  }

  async decideChanges(params: {
    sessionId: string;
    workspaceId: string;
    changeId?: string;
    changeIds?: string[];
    decision: string;
  }): Promise<void> {
    await this.requireSession(params.sessionId, params.workspaceId);
    const ids = params.changeIds ?? (params.changeId ? [params.changeId] : []);
    await this.repo.setDecisionForChanges(
      ids,
      params.sessionId,
      params.decision,
    );
  }

  // ---- maker-checker approval ----

  /** Route the session's accepted changes to a second person before apply. */
  async submitForApproval(
    sessionId: string,
    workspaceId: string,
  ): Promise<KnowledgeAgentSession> {
    const session = await this.requireSession(sessionId, workspaceId);
    if (session.status === 'applied') {
      throw new BadRequestException('This session has already been applied.');
    }
    await this.repo.updateSession(
      {
        approvalStatus: 'pending',
        submittedAt: new Date(),
        reviewerId: null,
        reviewedAt: null,
        reviewNote: null,
      },
      session.id,
    );
    return this.requireSession(sessionId, workspaceId);
  }

  /** Approve or reject a submitted session. The reviewer must be able to edit
   *  the space and must NOT be the session's creator (two-person rule). */
  async reviewSession(params: {
    sessionId: string;
    workspaceId: string;
    reviewer: User;
    decision: 'approved' | 'rejected';
    note?: string;
  }): Promise<KnowledgeAgentSession> {
    const session = await this.requireSession(
      params.sessionId,
      params.workspaceId,
    );
    if (session.approvalStatus !== 'pending') {
      throw new BadRequestException('This session is not awaiting approval.');
    }
    if (session.creatorId === params.reviewer.id) {
      throw new ForbiddenException(
        'You cannot approve your own submission — a different person must review it.',
      );
    }
    await this.assertActingCanEdit(params.reviewer, session.spaceId);

    await this.repo.updateSession(
      {
        approvalStatus: params.decision,
        reviewerId: params.reviewer.id,
        reviewedAt: new Date(),
        reviewNote: params.note ?? null,
      },
      session.id,
    );
    return this.requireSession(params.sessionId, params.workspaceId);
  }

  /** Sessions awaiting approval that the given user is allowed to review. */
  async listPendingApprovals(
    workspaceId: string,
    reviewer: User,
  ): Promise<KnowledgeAgentSession[]> {
    const pending = await this.repo.listPendingApprovals(workspaceId);
    const reviewable: KnowledgeAgentSession[] = [];
    for (const session of pending) {
      if (session.creatorId === reviewer.id) continue; // can't review own
      try {
        await this.assertActingCanEdit(reviewer, session.spaceId);
        reviewable.push(session);
      } catch {
        // not allowed to edit this space — skip
      }
    }
    return reviewable;
  }

  async applySession(
    sessionId: string,
    workspaceId: string,
  ): Promise<KnowledgeAgentSession> {
    const session = await this.requireSession(sessionId, workspaceId);
    // Apply is blocked while approval is pending or after a rejection.
    if (session.approvalStatus === 'pending') {
      throw new ForbiddenException(
        'This change-set is awaiting approval and cannot be applied yet.',
      );
    }
    if (session.approvalStatus === 'rejected') {
      throw new ForbiddenException(
        'This change-set was rejected. Address the feedback and resubmit for approval.',
      );
    }
    await this.repo.updateSession(
      { status: 'applying', error: null },
      session.id,
    );
    await this.aiQueue.add(QueueJob.KNOWLEDGE_AGENT_APPLY, {
      sessionId,
      workspaceId,
    });
    return this.requireSession(sessionId, workspaceId);
  }

  // ---- async workers (queue processor) ----

  async runAnalysis(sessionId: string, workspaceId: string): Promise<void> {
    try {
      const session = await this.requireSession(sessionId, workspaceId);
      const context = await this.contextService.gatherSpaceContext(
        session.spaceId,
        workspaceId,
        session.creatorId,
      );
      const corpus = this.buildCorpus(session);

      const { report, questions } = await this.agent.analyze({
        corpus,
        context,
      });

      await this.repo.updateSession(
        {
          report: report as any,
          questions: questions as any,
          status: 'awaiting_questions',
        },
        sessionId,
      );
    } catch (err: any) {
      // Log only the error class + HTTP status, never the message/stack/url:
      // upstream (LLM) errors can echo corpus content (user/file text, PII).
      this.logger.error(
        `Analysis failed for ${sessionId}: name=${err?.name ?? 'Error'} status=${err?.statusCode ?? '?'}`,
      );
      // Persist a generic message — session.error is returned to the client.
      await this.repo.updateSession(
        { status: 'failed', error: 'Analysis failed. Check server logs.' },
        sessionId,
      );
    }
  }

  async runProposal(sessionId: string, workspaceId: string): Promise<void> {
    try {
      const session = await this.requireSession(sessionId, workspaceId);
      const context = await this.contextService.gatherSpaceContext(
        session.spaceId,
        workspaceId,
        session.creatorId,
      );
      const corpus = this.buildCorpus(session);
      const report = (session.report as unknown as AgentReport) ?? {
        summary: '',
        findings: [],
        spaceFit: { fits: true, reason: '' },
      };
      const answers =
        (session.answers as unknown as AnswerInput[] | null) ?? [];

      const proposed = await this.agent.propose({
        corpus,
        context,
        report,
        answers,
      });

      await this.repo.deleteChangesForSession(sessionId);

      const rows = await Promise.all(
        proposed.map((change, index) =>
          this.toChangeRow(change, session, index),
        ),
      );

      await this.repo.insertChanges(rows);

      await this.repo.updateSession({ status: 'awaiting_review' }, sessionId);
    } catch (err: any) {
      this.logger.error(
        `Proposal failed for ${sessionId}: name=${err?.name ?? 'Error'} status=${err?.statusCode ?? '?'}`,
      );
      await this.repo.updateSession(
        { status: 'failed', error: 'Proposal failed. Check server logs.' },
        sessionId,
      );
    }
  }

  async runApply(sessionId: string, workspaceId: string): Promise<void> {
    const session = await this.requireSession(sessionId, workspaceId);
    const acting = await this.db
      .selectFrom('users')
      .selectAll()
      .where('id', '=', session.creatorId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();

    if (!acting) {
      await this.repo.updateSession(
        { status: 'failed', error: 'Acting user not found' },
        sessionId,
      );
      return;
    }

    // Re-verify authorization at apply time: the controller check was taken when
    // /apply was called, but the job runs asynchronously and the user's role on
    // the space may have been revoked in the meantime.
    try {
      await this.assertActingCanEdit(acting as User, session.spaceId);
    } catch {
      await this.repo.updateSession(
        {
          status: 'failed',
          error: 'Acting user no longer has permission on this space',
        },
        sessionId,
      );
      return;
    }

    const changes = await this.repo.listChangesForSession(sessionId);
    const accepted = changes.filter((c) => c.decision === 'accepted');
    const ordered = this.orderChangesForApply(accepted);

    // Maps a newly created page's tempId to its real id once created, so child
    // pages accepted in the same session can be nested under their new parent.
    const tempIdToPageId = new Map<string, string>();

    let hadFailure = false;

    for (const change of ordered) {
      try {
        await this.applyChange(change, session, acting as User, tempIdToPageId);
        await this.repo.updateChange(
          { applyStatus: 'applied', applyError: null },
          change.id,
          session.id,
        );
      } catch (err: any) {
        hadFailure = true;
        this.logger.warn(
          `Apply failed for change ${change.id}: name=${err?.name ?? 'Error'}`,
        );
        await this.repo.updateChange(
          { applyStatus: 'apply_failed', applyError: err?.message ?? 'failed' },
          change.id,
          session.id,
        );
      }
    }

    await this.repo.updateSession(
      {
        status: 'applied',
        error: hadFailure ? 'Some changes failed to apply' : null,
      },
      sessionId,
    );
  }

  // ---- helpers ----

  private async applyChange(
    change: KnowledgeAgentChange,
    session: KnowledgeAgentSession,
    user: User,
    tempIdToPageId: Map<string, string>,
  ): Promise<void> {
    const workspaceId = session.workspaceId;

    if (change.changeType === 'create_page') {
      await this.assertActingCanEdit(user, session.spaceId);
      // Prefer a freshly created parent (referenced by parentTempId) when its
      // create change was also accepted; fall back to an existing parent page.
      const parentPageId =
        (change.parentTempId
          ? tempIdToPageId.get(change.parentTempId)
          : undefined) ??
        change.targetParentPageId ??
        undefined;
      const created = await this.pageService.create(user.id, workspaceId, {
        title: change.title ?? undefined,
        content: change.proposedContentMd ?? '',
        format: 'markdown',
        spaceId: session.spaceId,
        parentPageId,
      });
      if (change.tempId) tempIdToPageId.set(change.tempId, created.id);
      await this.repo.updateChange(
        { appliedPageId: created.id },
        change.id,
        session.id,
      );
      return;
    }

    if (change.changeType === 'update_page') {
      if (!change.targetPageId) {
        throw new Error('No target page to update');
      }
      const page = await this.pageRepo.findById(change.targetPageId, {
        includeContent: true,
      });
      if (!page || page.deletedAt) {
        throw new Error('Target page no longer exists');
      }
      // Re-check edit permission against the page's actual space.
      await this.assertActingCanEdit(user, page.spaceId);
      // Staleness guard: the page must match the snapshot taken at proposal
      // time, otherwise we would silently overwrite concurrent edits.
      const currentMd = page.content ? jsonToMarkdown(page.content) : '';
      if (
        (change.originalContentMd ?? '').trim() !== currentMd.trim()
      ) {
        throw new Error(
          'Page changed since the proposal was generated. Re-run the proposal or edit the change.',
        );
      }
      await this.pageService.update(
        page,
        {
          pageId: page.id,
          title: change.title ?? page.title ?? undefined,
          content: change.proposedContentMd ?? '',
          operation: 'replace',
          format: 'markdown',
        },
        user,
      );
      await this.repo.updateChange(
        { appliedPageId: page.id },
        change.id,
        session.id,
      );
      return;
    }

    if (change.changeType === 'remove_page') {
      if (!change.targetPageId) {
        throw new Error('No target page to remove');
      }
      const page = await this.pageRepo.findById(change.targetPageId, {
        includeContent: true,
      });
      if (!page || page.deletedAt) {
        throw new Error('Target page no longer exists');
      }
      // Deletion is a destructive, LLM-proposed action: re-check edit
      // permission on the page's space and require the page to still match the
      // snapshot taken at proposal time before removing it.
      await this.assertActingCanEdit(user, page.spaceId);
      const currentMd = page.content ? jsonToMarkdown(page.content) : '';
      if ((change.originalContentMd ?? '').trim() !== currentMd.trim()) {
        throw new Error(
          'Page changed since the removal was proposed. Re-run the proposal to confirm the deletion.',
        );
      }
      await this.pageService.removePage(
        change.targetPageId,
        user.id,
        workspaceId,
      );
      return;
    }

    throw new Error(`Unknown change type: ${change.changeType}`);
  }

  /**
   * Orders accepted changes so that a newly created parent page (identified by
   * its tempId) is always applied before any child that nests under it via
   * parentTempId. Order is otherwise stable (preserves the proposal sortOrder).
   */
  private orderChangesForApply(
    changes: KnowledgeAgentChange[],
  ): KnowledgeAgentChange[] {
    const byTempId = new Map<string, KnowledgeAgentChange>();
    for (const c of changes) {
      if (c.tempId) byTempId.set(c.tempId, c);
    }

    const ordered: KnowledgeAgentChange[] = [];
    const placed = new Set<string>();
    const inProgress = new Set<string>();

    const visit = (c: KnowledgeAgentChange): void => {
      if (placed.has(c.id) || inProgress.has(c.id)) return; // placed or cycle
      inProgress.add(c.id);
      if (c.parentTempId) {
        const parent = byTempId.get(c.parentTempId);
        if (parent && parent.id !== c.id) visit(parent);
      }
      inProgress.delete(c.id);
      placed.add(c.id);
      ordered.push(c);
    };

    for (const c of changes) visit(c);
    return ordered;
  }

  private async toChangeRow(
    change: ProposedChange,
    session: KnowledgeAgentSession,
    sortOrder: number,
  ) {
    let targetPageId: string | null = null;
    let originalContentMd: string | null = null;
    let targetParentPageId: string | null = null;

    if (change.targetPageSlugId) {
      targetPageId =
        (await this.contextService.resolvePageIdBySlug(
          change.targetPageSlugId,
          session.spaceId,
        )) ?? null;

      if (targetPageId) {
        const page = await this.pageRepo.findById(targetPageId, {
          includeContent: true,
        });
        originalContentMd = page?.content
          ? jsonToMarkdown(page.content)
          : null;
      }
    }

    if (change.targetParentPageSlugId) {
      targetParentPageId =
        (await this.contextService.resolvePageIdBySlug(
          change.targetParentPageSlugId,
          session.spaceId,
        )) ?? null;
    }

    return {
      sessionId: session.id,
      workspaceId: session.workspaceId,
      spaceId: session.spaceId,
      changeType: change.changeType,
      targetPageId,
      targetParentPageId,
      tempId: change.tempId ?? null,
      parentTempId: change.parentTempId ?? null,
      title: change.title ?? null,
      proposedContentMd: change.proposedContentMd ?? null,
      originalContentMd,
      rationale: change.rationale ?? null,
      confidence: change.confidence ?? null,
      decision: 'pending',
      sortOrder,
    };
  }

  private buildCorpus(session: KnowledgeAgentSession): string {
    const files =
      (session.inputFiles as unknown as ExtractedFile[] | null) ?? [];
    return this.intakeService.buildCorpus(session.inputText, files);
  }

  private async requireSession(
    sessionId: string,
    workspaceId: string,
  ): Promise<KnowledgeAgentSession> {
    const session = await this.repo.findSessionById(sessionId, workspaceId);
    if (!session) throw new NotFoundException('Knowledge agent session not found');
    return session;
  }
}
