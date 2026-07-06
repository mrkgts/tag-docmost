import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { jsonToMarkdown } from '../../../collaboration/collaboration.util';
import { EMBEDDING_PROVIDER } from '../providers/kb-qa.tokens';
import { EmbeddingProvider } from '../providers/embedding-provider.interface';
import { PageEmbeddingRepo } from '../repos/page-embedding.repo';
import { chunkMarkdown } from '../text/chunk';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    @Inject(EMBEDDING_PROVIDER) private readonly provider: EmbeddingProvider,
    private readonly repo: PageEmbeddingRepo,
    private readonly pageRepo: PageRepo,
  ) {}

  /**
   * Re-embed a single page: fetch its current content, chunk, embed, and
   * atomically replace its stored vectors. A deleted/empty page has its
   * embeddings removed so it can never surface in an answer.
   */
  async embedPage(pageId: string): Promise<void> {
    const page = await this.pageRepo.findById(pageId, { includeContent: true });
    if (!page || page.deletedAt) {
      await this.repo.deleteForPage(pageId);
      return;
    }

    const md = page.content ? jsonToMarkdown(page.content) : '';
    const title = page.title ? `# ${page.title}\n\n` : '';
    const chunks = chunkMarkdown(title + md);
    if (chunks.length === 0) {
      await this.repo.deleteForPage(pageId);
      return;
    }

    const vectors = await this.provider.embedDocuments(
      chunks.map((c) => c.content),
    );

    await this.repo.replaceForPage({
      pageId: page.id,
      spaceId: page.spaceId,
      workspaceId: page.workspaceId,
      modelName: this.provider.modelName,
      modelDimensions: this.provider.dimensions,
      chunks: chunks.map((c, i) => ({
        content: c.content,
        embedding: vectors[i],
        chunkIndex: c.index,
        chunkStart: c.start,
        chunkLength: c.length,
      })),
    });
  }

  /**
   * Backfill embeddings for every page in a workspace (optionally one space).
   * Processed one page at a time to bound memory and model load; returns the
   * number of pages embedded. Intended to run from the reindex endpoint / a job.
   */
  async backfillWorkspace(
    workspaceId: string,
    spaceId?: string,
  ): Promise<{ pages: number; failures: number }> {
    let query = this.db
      .selectFrom('pages')
      .select(['id'])
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is', null);
    if (spaceId) query = query.where('spaceId', '=', spaceId);

    const rows = await query.execute();
    let failures = 0;

    for (const row of rows) {
      try {
        await this.embedPage(row.id);
      } catch (err: any) {
        failures += 1;
        this.logger.warn(
          `Backfill failed for page ${row.id}: ${err?.name ?? 'Error'}`,
        );
      }
    }

    this.logger.log(
      `Backfill complete for workspace ${workspaceId}: ${rows.length} pages, ${failures} failures.`,
    );
    return { pages: rows.length, failures };
  }
}
