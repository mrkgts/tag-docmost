import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { InsertableAudit } from '@docmost/db/types/entity.types';
import {
  CursorPaginationResult,
  executeWithCursorPagination,
} from '@docmost/db/pagination/cursor-pagination';
import { AuditLogQueryDto } from './dto/audit.dto';

export interface AuditLogItem {
  id: string;
  workspaceId: string;
  actorId: string | null;
  actorType: string;
  event: string;
  resourceType: string;
  resourceId: string | null;
  spaceId: string | null;
  changes: unknown;
  metadata: unknown;
  ipAddress: string | null;
  createdAt: Date;
  actor?: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
  };
  resource?: {
    id: string;
    name: string;
    slug?: string;
    slugId?: string;
  };
}

@Injectable()
export class AuditRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async insert(data: InsertableAudit): Promise<void> {
    await this.db.insertInto('audit').values(data).execute();
  }

  async insertMany(rows: InsertableAudit[]): Promise<void> {
    if (rows.length === 0) return;
    await this.db.insertInto('audit').values(rows).execute();
  }

  async findLogs(
    workspaceId: string,
    params: AuditLogQueryDto,
  ): Promise<CursorPaginationResult<AuditLogItem>> {
    let base = this.db
      .selectFrom('audit')
      .leftJoin('users as actor', 'actor.id', 'audit.actorId')
      .select([
        'audit.id as id',
        'audit.workspaceId as workspaceId',
        'audit.actorId as actorId',
        'audit.actorType as actorType',
        'audit.event as event',
        'audit.resourceType as resourceType',
        'audit.resourceId as resourceId',
        'audit.spaceId as spaceId',
        'audit.changes as changes',
        'audit.metadata as metadata',
        'audit.ipAddress as ipAddress',
        'audit.createdAt as createdAt',
        'actor.name as actorName',
        'actor.email as actorEmail',
        'actor.avatarUrl as actorAvatarUrl',
      ])
      .where('audit.workspaceId', '=', workspaceId);

    if (params.event) {
      base = base.where('audit.event', '=', params.event);
    }
    if (params.resourceType) {
      base = base.where('audit.resourceType', '=', params.resourceType);
    }
    if (params.actorId) {
      base = base.where('audit.actorId', '=', params.actorId);
    }
    if (params.spaceId) {
      base = base.where('audit.spaceId', '=', params.spaceId);
    }
    if (params.startDate) {
      base = base.where('audit.createdAt', '>=', new Date(params.startDate));
    }
    if (params.endDate) {
      base = base.where('audit.createdAt', '<=', new Date(params.endDate));
    }

    const query = this.db.selectFrom(base.as('sub')).selectAll('sub');

    const result = await executeWithCursorPagination(query, {
      perPage: params.limit ?? 20,
      cursor: params.cursor,
      fields: [{ expression: 'sub.id', direction: 'desc', key: 'id' }],
      parseCursor: (cursor) => ({ id: cursor.id }),
    });

    const items: AuditLogItem[] = result.items.map((row: any) => ({
      id: row.id,
      workspaceId: row.workspaceId,
      actorId: row.actorId,
      actorType: row.actorType,
      event: row.event,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      spaceId: row.spaceId,
      changes: row.changes,
      metadata: row.metadata,
      ipAddress: row.ipAddress,
      createdAt: row.createdAt,
      actor: row.actorId
        ? {
            id: row.actorId,
            name: row.actorName,
            email: row.actorEmail,
            avatarUrl: row.actorAvatarUrl,
          }
        : undefined,
    }));

    await this.enrichResources(items);

    return { items, meta: result.meta };
  }

  /**
   * Best-effort resolution of the human-facing resource each log points at,
   * batched by type. Unknown/deleted resources are simply left undefined and
   * the UI falls back to the raw resource type + id.
   */
  private async enrichResources(items: AuditLogItem[]): Promise<void> {
    const idsByType = (type: string) =>
      Array.from(
        new Set(
          items
            .filter((i) => i.resourceType === type && i.resourceId)
            .map((i) => i.resourceId as string),
        ),
      );

    const pageIds = idsByType('page');
    const spaceIds = idsByType('space');
    const userIds = idsByType('user');
    const groupIds = idsByType('group');

    const [pages, spaces, users, groups] = await Promise.all([
      pageIds.length
        ? this.db
            .selectFrom('pages')
            .select(['id', 'title', 'slugId'])
            .where('id', 'in', pageIds)
            .execute()
        : Promise.resolve([]),
      spaceIds.length
        ? this.db
            .selectFrom('spaces')
            .select(['id', 'name', 'slug'])
            .where('id', 'in', spaceIds)
            .execute()
        : Promise.resolve([]),
      userIds.length
        ? this.db
            .selectFrom('users')
            .select(['id', 'name'])
            .where('id', 'in', userIds)
            .execute()
        : Promise.resolve([]),
      groupIds.length
        ? this.db
            .selectFrom('groups')
            .select(['id', 'name'])
            .where('id', 'in', groupIds)
            .execute()
        : Promise.resolve([]),
    ]);

    const pageMap = new Map(pages.map((p) => [p.id, p]));
    const spaceMap = new Map(spaces.map((s) => [s.id, s]));
    const userMap = new Map(users.map((u) => [u.id, u]));
    const groupMap = new Map(groups.map((g) => [g.id, g]));

    for (const item of items) {
      if (!item.resourceId) continue;
      if (item.resourceType === 'page') {
        const p = pageMap.get(item.resourceId);
        if (p)
          item.resource = {
            id: p.id,
            name: p.title ?? '',
            slugId: p.slugId,
          };
      } else if (item.resourceType === 'space') {
        const s = spaceMap.get(item.resourceId);
        if (s) item.resource = { id: s.id, name: s.name ?? '', slug: s.slug };
      } else if (item.resourceType === 'user') {
        const u = userMap.get(item.resourceId);
        if (u) item.resource = { id: u.id, name: u.name ?? '' };
      } else if (item.resourceType === 'group') {
        const g = groupMap.get(item.resourceId);
        if (g) item.resource = { id: g.id, name: g.name ?? '' };
      }
    }
  }

  async getWorkspaceAuditRetention(
    workspaceId: string,
  ): Promise<number | null> {
    const row = await this.db
      .selectFrom('workspaces')
      .select('auditRetentionDays')
      .where('id', '=', workspaceId)
      .executeTakeFirst();
    return row?.auditRetentionDays == null
      ? null
      : Number(row.auditRetentionDays);
  }

  async setWorkspaceAuditRetention(
    workspaceId: string,
    retentionDays: number,
  ): Promise<void> {
    await this.db
      .updateTable('workspaces')
      .set({ auditRetentionDays: BigInt(retentionDays) as any })
      .where('id', '=', workspaceId)
      .execute();
  }

  /** Delete logs older than `retentionDays` for a workspace (0 = keep forever). */
  async deleteExpired(
    workspaceId: string,
    retentionDays: number,
  ): Promise<void> {
    if (!retentionDays || retentionDays <= 0) return;
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    await this.db
      .deleteFrom('audit')
      .where('workspaceId', '=', workspaceId)
      .where('createdAt', '<', cutoff)
      .execute();
  }
}
