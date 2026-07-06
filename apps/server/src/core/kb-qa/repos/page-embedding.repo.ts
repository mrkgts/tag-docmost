import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { dbOrTx } from '@docmost/db/utils';

export interface EmbeddingChunkInput {
  content: string;
  embedding: number[];
  chunkIndex: number;
  chunkStart: number;
  chunkLength: number;
}

export interface EmbeddingSearchHit {
  pageId: string;
  spaceId: string;
  chunkContent: string;
  chunkIndex: number;
  similarity: number;
  pageTitle: string | null;
  pageSlugId: string | null;
}

@Injectable()
export class PageEmbeddingRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  /** pgvector accepts a vector literal as the text form `[0.1,0.2,…]`. */
  private serialize(vec: number[]): string {
    return `[${vec.join(',')}]`;
  }

  async deleteForPage(
    pageId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .deleteFrom('pageEmbeddings')
      .where('pageId', '=', pageId)
      .execute();
  }

  /**
   * Replace all chunks for a page in a single transaction so a page never has a
   * half-updated embedding set visible to search.
   */
  async replaceForPage(
    params: {
      pageId: string;
      spaceId: string;
      workspaceId: string;
      modelName: string;
      modelDimensions: number;
      chunks: EmbeddingChunkInput[];
    },
    trx?: KyselyTransaction,
  ): Promise<void> {
    const run = async (t: KyselyTransaction) => {
      await this.deleteForPage(params.pageId, t);
      if (params.chunks.length === 0) return;
      await t
        .insertInto('pageEmbeddings')
        .values(
          params.chunks.map((c) => ({
            pageId: params.pageId,
            spaceId: params.spaceId,
            workspaceId: params.workspaceId,
            attachmentId: null,
            modelName: params.modelName,
            modelDimensions: params.modelDimensions,
            embedding: sql`${this.serialize(c.embedding)}::vector` as any,
            content: c.content,
            chunkIndex: c.chunkIndex,
            chunkStart: c.chunkStart,
            chunkLength: c.chunkLength,
          })),
        )
        .execute();
    };

    if (trx) return run(trx);
    await this.db.transaction().execute(run);
  }

  /**
   * Cosine-similarity search restricted to the given workspace and a set of
   * space ids the caller has already authorized. Page-level permission
   * filtering is applied by the caller on the returned pageIds.
   */
  async search(params: {
    workspaceId: string;
    spaceIds: string[];
    queryVector: number[];
    limit: number;
  }): Promise<EmbeddingSearchHit[]> {
    if (params.spaceIds.length === 0) return [];
    const vec = sql`${this.serialize(params.queryVector)}::vector`;

    const rows = await this.db
      .selectFrom('pageEmbeddings as pe')
      .innerJoin('pages as p', 'p.id', 'pe.pageId')
      .select([
        'pe.pageId as pageId',
        'pe.spaceId as spaceId',
        'pe.content as chunkContent',
        'pe.chunkIndex as chunkIndex',
        'p.title as pageTitle',
        'p.slugId as pageSlugId',
        sql<number>`1 - (pe.embedding <=> ${vec})`.as('similarity'),
      ])
      .where('pe.workspaceId', '=', params.workspaceId)
      .where('pe.spaceId', 'in', params.spaceIds)
      .where('pe.deletedAt', 'is', null)
      .where('p.deletedAt', 'is', null)
      .orderBy(sql`pe.embedding <=> ${vec}`, 'asc')
      .limit(params.limit)
      .execute();

    return rows.map((r: any) => ({
      pageId: r.pageId,
      spaceId: r.spaceId,
      chunkContent: r.chunkContent ?? '',
      chunkIndex: r.chunkIndex ?? 0,
      similarity: Number(r.similarity ?? 0),
      pageTitle: r.pageTitle ?? null,
      pageSlugId: r.pageSlugId ?? null,
    }));
  }

  async countForWorkspace(workspaceId: string): Promise<number> {
    const row = await this.db
      .selectFrom('pageEmbeddings')
      .select((eb) => eb.fn.countAll<string>().as('c'))
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
    return Number(row?.c ?? 0);
  }
}
