import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { Insertable, Selectable, Updateable } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { KbKnowledgeGaps } from '@docmost/db/types/steward.types';

export type KnowledgeGap = Selectable<KbKnowledgeGaps>;

@Injectable()
export class KbGapRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async insert(gap: Insertable<KbKnowledgeGaps>): Promise<KnowledgeGap> {
    return this.db
      .insertInto('kbKnowledgeGaps')
      .values(gap)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async list(
    workspaceId: string,
    status: string | undefined,
    limit = 100,
  ): Promise<KnowledgeGap[]> {
    let q = this.db
      .selectFrom('kbKnowledgeGaps')
      .selectAll()
      .where('workspaceId', '=', workspaceId);
    if (status) q = q.where('status', '=', status);
    return q.orderBy('id', 'desc').limit(limit).execute();
  }

  async getById(
    gapId: string,
    workspaceId: string,
  ): Promise<KnowledgeGap | undefined> {
    return this.db
      .selectFrom('kbKnowledgeGaps')
      .selectAll()
      .where('id', '=', gapId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  async update(
    update: Updateable<KbKnowledgeGaps>,
    gapId: string,
    workspaceId: string,
  ): Promise<void> {
    await this.db
      .updateTable('kbKnowledgeGaps')
      .set({ ...update, updatedAt: new Date() })
      .where('id', '=', gapId)
      .where('workspaceId', '=', workspaceId)
      .execute();
  }

  async countOpenForQuestion(
    workspaceId: string,
    question: string,
  ): Promise<number> {
    const row = await this.db
      .selectFrom('kbKnowledgeGaps')
      .select((eb) => eb.fn.countAll<string>().as('c'))
      .where('workspaceId', '=', workspaceId)
      .where('question', '=', question)
      .where('status', 'in', ['open', 'triaged'])
      .executeTakeFirst();
    return Number(row?.c ?? 0);
  }
}
