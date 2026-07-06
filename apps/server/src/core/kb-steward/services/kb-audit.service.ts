import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { User } from '@docmost/db/types/entity.types';
import SpaceAbilityFactory from '../../casl/abilities/space-ability.factory';
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from '../../casl/interfaces/space-ability.type';
import { KNOWLEDGE_AGENT } from '../../knowledge-agent/services/agent/knowledge-agent.tokens';
import { KnowledgeAgent } from '../../knowledge-agent/services/agent/knowledge-agent.interface';
import { KnowledgeAgentContextService } from '../../knowledge-agent/services/knowledge-agent-context.service';
import { KbAuditRepo } from '../repos/kb-audit.repo';

@Injectable()
export class KbAuditService {
  private readonly logger = new Logger(KbAuditService.name);

  constructor(
    @Inject(KNOWLEDGE_AGENT) private readonly agent: KnowledgeAgent,
    private readonly contextService: KnowledgeAgentContextService,
    private readonly repo: KbAuditRepo,
    private readonly spaceAbility: SpaceAbilityFactory,
  ) {}

  /** Kick off a health audit of a space. Runs in the background (MVP); the
   *  client polls the run status. */
  async startRun(params: {
    workspaceId: string;
    spaceId: string;
    user: User;
  }) {
    await this.assertCanEdit(params.user, params.spaceId);

    const run = await this.repo.insertRun({
      workspaceId: params.workspaceId,
      spaceId: params.spaceId,
      creatorId: params.user.id,
      status: 'running',
    });

    // Fire-and-forget; a durable queue job is the intended follow-up.
    void this.runAudit(
      run.id,
      params.workspaceId,
      params.spaceId,
      params.user.id,
    ).catch((err) =>
      this.logger.error(
        `Audit run ${run.id} crashed: ${err?.name ?? 'Error'}`,
      ),
    );

    return run;
  }

  async runAudit(
    runId: string,
    workspaceId: string,
    spaceId: string,
    userId: string,
  ): Promise<void> {
    try {
      const context = await this.contextService.gatherSpaceContext(
        spaceId,
        workspaceId,
        userId,
      );

      const { summary, findings } = await this.agent.audit({ context });

      const rows = await Promise.all(
        findings.map(async (f) => {
          const pageId = f.pageSlugId
            ? ((await this.contextService.resolvePageIdBySlug(
                f.pageSlugId,
                spaceId,
              )) ?? null)
            : null;
          return {
            runId,
            workspaceId,
            spaceId,
            pageId,
            pageSlugId: f.pageSlugId ?? null,
            kind: f.kind,
            severity: f.severity,
            detail: f.detail,
            suggestedAction: f.suggestedAction ?? null,
          };
        }),
      );

      await this.repo.insertFindings(rows);
      await this.repo.updateRun(
        { status: 'completed', summary, findingsCount: rows.length },
        runId,
      );
    } catch (err: any) {
      this.logger.error(
        `Audit failed for run ${runId}: name=${err?.name ?? 'Error'} status=${err?.statusCode ?? '?'}`,
      );
      await this.repo.updateRun(
        { status: 'failed', error: 'Audit failed. Check server logs.' },
        runId,
      );
    }
  }

  async listRuns(workspaceId: string, user: User, spaceId?: string) {
    if (spaceId) await this.assertCanRead(user, spaceId);
    return this.repo.listRuns(workspaceId, spaceId);
  }

  async getRun(runId: string, workspaceId: string, user: User) {
    const run = await this.repo.getRun(runId, workspaceId);
    if (!run) throw new NotFoundException('Audit run not found');
    await this.assertCanRead(user, run.spaceId);
    const findings = await this.repo.listFindingsForRun(runId);
    return { run, findings };
  }

  async decideFinding(params: {
    findingId: string;
    workspaceId: string;
    user: User;
    status: 'dismissed' | 'resolved' | 'open';
  }): Promise<void> {
    const finding = await this.repo.getFinding(
      params.findingId,
      params.workspaceId,
    );
    if (!finding) throw new NotFoundException('Finding not found');
    await this.assertCanEdit(params.user, finding.spaceId);
    await this.repo.setFindingStatus(
      params.findingId,
      params.workspaceId,
      params.status,
    );
  }

  private async assertCanEdit(user: User, spaceId: string) {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Edit, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }
  }

  private async assertCanRead(user: User, spaceId: string) {
    const ability = await this.spaceAbility.createForUser(user, spaceId);
    if (ability.cannot(SpaceCaslAction.Read, SpaceCaslSubject.Page)) {
      throw new ForbiddenException();
    }
  }
}
