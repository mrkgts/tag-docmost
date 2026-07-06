import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { KbGapRepo, KnowledgeGap } from '../repos/kb-gap.repo';

@Injectable()
export class KbGapService {
  private readonly logger = new Logger(KbGapService.name);

  constructor(private readonly repo: KbGapRepo) {}

  /**
   * Record a question the KB could not answer. Best-effort and de-duplicated:
   * an identical still-open question is not logged twice. Never throws — it is
   * called from the Q&A hot path.
   */
  async recordQaMiss(params: {
    workspaceId: string;
    userId: string;
    question: string;
  }): Promise<void> {
    try {
      const question = params.question.trim();
      if (question.length === 0) return;
      const existing = await this.repo.countOpenForQuestion(
        params.workspaceId,
        question,
      );
      if (existing > 0) return;
      await this.repo.insert({
        workspaceId: params.workspaceId,
        creatorId: params.userId,
        question,
        source: 'qa_miss',
      });
    } catch (err: any) {
      this.logger.warn(
        `Failed to record knowledge gap: ${err?.name ?? 'Error'}`,
      );
    }
  }

  async createManual(params: {
    workspaceId: string;
    userId: string;
    question: string;
    spaceId?: string;
  }): Promise<KnowledgeGap> {
    return this.repo.insert({
      workspaceId: params.workspaceId,
      creatorId: params.userId,
      spaceId: params.spaceId ?? null,
      question: params.question.trim(),
      source: 'manual',
    });
  }

  async list(
    workspaceId: string,
    status?: string,
  ): Promise<KnowledgeGap[]> {
    return this.repo.list(workspaceId, status);
  }

  async decide(params: {
    gapId: string;
    workspaceId: string;
    status: 'open' | 'triaged' | 'resolved' | 'dismissed';
    note?: string;
    sessionId?: string;
  }): Promise<void> {
    const gap = await this.repo.getById(params.gapId, params.workspaceId);
    if (!gap) throw new NotFoundException('Knowledge gap not found');
    await this.repo.update(
      {
        status: params.status,
        note: params.note ?? gap.note,
        sessionId: params.sessionId ?? gap.sessionId,
      },
      params.gapId,
      params.workspaceId,
    );
  }
}
