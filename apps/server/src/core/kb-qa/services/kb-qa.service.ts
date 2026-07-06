import { Injectable, Logger } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { generateText } from 'ai';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { AiProviderService } from '../../../integrations/ai/ai-provider.service';
import { KbGapService } from '../../kb-gaps/services/kb-gap.service';
import { RetrievalService, RetrievedChunk } from './retrieval.service';

export interface AnswerSource {
  ref: number;
  pageId: string;
  spaceId: string;
  title: string | null;
  slugId: string | null;
}

export interface AskResult {
  answer: string;
  sources: AnswerSource[];
  chatId: string | null;
}

const ANSWER_SYSTEM = `You are the TAG Knowledge Base assistant. You answer questions using ONLY the CONTEXT passages retrieved from TAG's knowledge base.

RULES:
- Answer strictly from the CONTEXT. Never use outside knowledge or guess.
- If the CONTEXT does not contain the answer, say so plainly ("I couldn't find this in the knowledge base.") and stop. Do not fabricate.
- Cite every claim with the bracketed source number(s) it came from, e.g. [1] or [2][3]. Put the citation right after the sentence it supports.
- Be concise and direct; front-load the answer. Use short paragraphs or bullets.
- Respect confidentiality: do not restate more personal/client data than needed to answer.
- Answer in the language of the question.`;

@Injectable()
export class KbQaService {
  private readonly logger = new Logger(KbQaService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly retrieval: RetrievalService,
    private readonly aiProvider: AiProviderService,
    private readonly gapService: KbGapService,
  ) {}

  async ask(params: {
    workspaceId: string;
    userId: string;
    question: string;
    chatId?: string;
  }): Promise<AskResult> {
    const question = params.question.trim();

    const chunks = await this.retrieval.retrieve({
      workspaceId: params.workspaceId,
      userId: params.userId,
      query: question,
      topK: 8,
    });

    if (chunks.length === 0) {
      // Capture the unanswerable question as a steward backlog item.
      await this.gapService.recordQaMiss({
        workspaceId: params.workspaceId,
        userId: params.userId,
        question,
      });
      const answer =
        "I couldn't find anything relevant in the knowledge base for that question.";
      const chatId = await this.persist(params, question, answer, []);
      return { answer, sources: [], chatId };
    }

    const { contextBlock, sources } = this.buildContext(chunks);

    const model = this.aiProvider.getAnswerModel();
    const { text } = await generateText({
      model,
      system: ANSWER_SYSTEM,
      prompt: `QUESTION:\n${question}\n\nCONTEXT:\n${contextBlock}\n\nAnswer the question using only the context above, with bracketed citations.`,
    });

    const answer = text.trim();
    const chatId = await this.persist(params, question, answer, sources);
    return { answer, sources, chatId };
  }

  /** Number sources by unique page (chunks from the same page share a ref). */
  private buildContext(chunks: RetrievedChunk[]): {
    contextBlock: string;
    sources: AnswerSource[];
  } {
    const refByPage = new Map<string, number>();
    const sources: AnswerSource[] = [];
    const blocks: string[] = [];

    for (const c of chunks) {
      let ref = refByPage.get(c.pageId);
      if (ref === undefined) {
        ref = sources.length + 1;
        refByPage.set(c.pageId, ref);
        sources.push({
          ref,
          pageId: c.pageId,
          spaceId: c.spaceId,
          title: c.pageTitle,
          slugId: c.pageSlugId,
        });
      }
      blocks.push(`[${ref}] ${c.pageTitle ?? 'Untitled'}\n${c.content}`);
    }

    return { contextBlock: blocks.join('\n\n---\n\n'), sources };
  }

  /**
   * Persist the exchange to the existing ai_chats / ai_chat_messages tables so
   * history works. Best-effort: a failed write must not fail the answer.
   */
  private async persist(
    params: { workspaceId: string; userId: string; chatId?: string },
    question: string,
    answer: string,
    sources: AnswerSource[],
  ): Promise<string | null> {
    try {
      let chatId = params.chatId ?? null;
      if (!chatId) {
        const chat = await this.db
          .insertInto('aiChats')
          .values({
            workspaceId: params.workspaceId,
            creatorId: params.userId,
            title: question.slice(0, 120),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        chatId = chat.id;
      }

      await this.db
        .insertInto('aiChatMessages')
        .values([
          {
            chatId,
            workspaceId: params.workspaceId,
            userId: params.userId,
            role: 'user',
            content: question,
          },
          {
            chatId,
            workspaceId: params.workspaceId,
            userId: params.userId,
            role: 'assistant',
            content: answer,
            metadata: { sources } as any,
          },
        ])
        .execute();

      return chatId;
    } catch (err: any) {
      this.logger.warn(`Failed to persist Q&A history: ${err?.name ?? 'Error'}`);
      return params.chatId ?? null;
    }
  }
}
