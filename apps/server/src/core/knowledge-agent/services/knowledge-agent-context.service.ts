import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { jsonToMarkdown } from '../../../collaboration/collaboration.util';
import { SpaceContext } from './agent/knowledge-agent.interface';

// v1: gather the most recent pages in the space as context. This is simple and
// deterministic; large knowledge bases can later evolve this to embeddings /
// retrieval without touching the agent or orchestrator.
const MAX_PAGES = 15;
const PER_PAGE_CHAR_BUDGET = 4000;
const TOTAL_CHAR_BUDGET = 45000;

@Injectable()
export class KnowledgeAgentContextService {
  private readonly logger = new Logger(KnowledgeAgentContextService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
  ) {}

  async gatherSpaceContext(
    spaceId: string,
    workspaceId: string,
    userId: string,
  ): Promise<SpaceContext> {
    const space = await this.db
      .selectFrom('spaces')
      .select(['id', 'name', 'slug'])
      .where('id', '=', spaceId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();

    if (!space) {
      throw new NotFoundException('Space not found');
    }

    const recent = await this.db
      .selectFrom('pages')
      .select(['id', 'slugId', 'title'])
      .where('spaceId', '=', spaceId)
      .where('deletedAt', 'is', null)
      .orderBy('updatedAt', 'desc')
      .limit(MAX_PAGES)
      .execute();

    const pages: SpaceContext['pages'] = [];
    let totalChars = 0;

    for (const p of recent) {
      if (totalChars >= TOTAL_CHAR_BUDGET) break;
      try {
        const full = await this.pageRepo.findById(p.id, {
          includeContent: true,
        });
        let md = full?.content ? jsonToMarkdown(full.content) : '';
        if (md.length > PER_PAGE_CHAR_BUDGET) {
          md = md.slice(0, PER_PAGE_CHAR_BUDGET) + '\n…(truncated)';
        }
        totalChars += md.length;
        pages.push({ slugId: p.slugId, title: p.title, contentMd: md });
      } catch (err: any) {
        this.logger.warn(
          `Failed to render page ${p.slugId} to markdown: ${err?.message}`,
        );
      }
    }

    const memberSpaceIds = await this.spaceMemberRepo.getUserSpaceIds(userId);
    const otherSpaceIds = (memberSpaceIds ?? []).filter(
      (id) => id !== spaceId,
    );

    let otherSpaces: SpaceContext['otherSpaces'] = [];
    if (otherSpaceIds.length > 0) {
      const rows = await this.db
        .selectFrom('spaces')
        .select(['name', 'slug'])
        .where('id', 'in', otherSpaceIds)
        .where('workspaceId', '=', workspaceId)
        .limit(30)
        .execute();
      otherSpaces = rows.map((s) => ({ name: s.name, slug: s.slug }));
    }

    return {
      spaceId: space.id,
      spaceSlug: space.slug,
      spaceName: space.name,
      pages,
      otherSpaces,
    };
  }

  /** Resolve a page slugId to its id within a space (for applying changes). */
  async resolvePageIdBySlug(
    slugId: string,
    spaceId: string,
  ): Promise<string | undefined> {
    const row = await this.db
      .selectFrom('pages')
      .select(['id'])
      .where('slugId', '=', slugId)
      .where('spaceId', '=', spaceId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    return row?.id;
  }

  /** Resolve a space slug to its id within a workspace (for space switch). */
  async resolveSpaceIdBySlug(
    slug: string,
    workspaceId: string,
  ): Promise<string | undefined> {
    const row = await this.db
      .selectFrom('spaces')
      .select(['id'])
      .where('slug', '=', slug)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
    return row?.id;
  }
}
