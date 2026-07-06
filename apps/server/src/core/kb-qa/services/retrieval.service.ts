import { Inject, Injectable } from '@nestjs/common';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { EMBEDDING_PROVIDER } from '../providers/kb-qa.tokens';
import { EmbeddingProvider } from '../providers/embedding-provider.interface';
import { PageEmbeddingRepo } from '../repos/page-embedding.repo';

export interface RetrievedChunk {
  pageId: string;
  spaceId: string;
  pageTitle: string | null;
  pageSlugId: string | null;
  content: string;
  similarity: number;
}

@Injectable()
export class RetrievalService {
  constructor(
    @Inject(EMBEDDING_PROVIDER) private readonly provider: EmbeddingProvider,
    private readonly repo: PageEmbeddingRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
  ) {}

  /**
   * Retrieve the most relevant KB chunks for a query, enforcing the SAME
   * permission model as the rest of the app:
   *  1. restrict to spaces the user is a member of (directly or via a group),
   *  2. rank by cosine similarity in pgvector,
   *  3. drop any chunk whose page is restricted from the user at page level.
   *
   * Over-fetches before the page-level filter so the final top-k isn't starved
   * when some hits are filtered out.
   */
  async retrieve(params: {
    workspaceId: string;
    userId: string;
    query: string;
    topK?: number;
  }): Promise<RetrievedChunk[]> {
    const topK = params.topK ?? 8;
    const query = params.query.trim();
    if (query.length === 0) return [];

    const spaceIds = await this.spaceMemberRepo.getUserSpaceIds(params.userId);
    if (spaceIds.length === 0) return [];

    const queryVector = await this.provider.embedQuery(query);

    const hits = await this.repo.search({
      workspaceId: params.workspaceId,
      spaceIds,
      queryVector,
      limit: topK * 3,
    });
    if (hits.length === 0) return [];

    // Page-level restriction filter (a page can be locked down within a space
    // the user otherwise belongs to).
    const uniquePageIds = [...new Set(hits.map((h) => h.pageId))];
    const accessible = new Set(
      await this.pagePermissionRepo.filterAccessiblePageIds({
        pageIds: uniquePageIds,
        userId: params.userId,
      }),
    );

    return hits
      .filter((h) => accessible.has(h.pageId))
      .slice(0, topK)
      .map((h) => ({
        pageId: h.pageId,
        spaceId: h.spaceId,
        pageTitle: h.pageTitle,
        pageSlugId: h.pageSlugId,
        content: h.chunkContent,
        similarity: h.similarity,
      }));
  }
}
