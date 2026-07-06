import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { dbOrTx } from '@docmost/db/utils';
import {
  InsertableKnowledgeAgentChange,
  InsertableKnowledgeAgentSession,
  KnowledgeAgentChange,
  KnowledgeAgentSession,
  UpdatableKnowledgeAgentChange,
  UpdatableKnowledgeAgentSession,
} from '@docmost/db/types/entity.types';

@Injectable()
export class KnowledgeAgentRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async insertSession(
    session: InsertableKnowledgeAgentSession,
    trx?: KyselyTransaction,
  ): Promise<KnowledgeAgentSession> {
    const db = dbOrTx(this.db, trx);
    return db
      .insertInto('knowledgeAgentSessions')
      .values(session)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async findSessionById(
    sessionId: string,
    workspaceId: string,
  ): Promise<KnowledgeAgentSession | undefined> {
    return this.db
      .selectFrom('knowledgeAgentSessions')
      .selectAll()
      .where('id', '=', sessionId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  async updateSession(
    update: UpdatableKnowledgeAgentSession,
    sessionId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .updateTable('knowledgeAgentSessions')
      .set({ ...update, updatedAt: new Date() })
      .where('id', '=', sessionId)
      .execute();
  }

  async listSessionsForUser(
    workspaceId: string,
    creatorId: string,
    limit = 30,
  ): Promise<KnowledgeAgentSession[]> {
    return this.db
      .selectFrom('knowledgeAgentSessions')
      .selectAll()
      .where('workspaceId', '=', workspaceId)
      .where('creatorId', '=', creatorId)
      .orderBy('id', 'desc')
      .limit(limit)
      .execute();
  }

  async listPendingApprovals(
    workspaceId: string,
    limit = 50,
  ): Promise<KnowledgeAgentSession[]> {
    return this.db
      .selectFrom('knowledgeAgentSessions')
      .selectAll()
      .where('workspaceId', '=', workspaceId)
      .where('approvalStatus', '=', 'pending')
      .orderBy('submittedAt', 'desc')
      .limit(limit)
      .execute();
  }

  async deleteSession(sessionId: string, workspaceId: string): Promise<void> {
    await this.db
      .deleteFrom('knowledgeAgentSessions')
      .where('id', '=', sessionId)
      .where('workspaceId', '=', workspaceId)
      .execute();
  }

  async insertChanges(
    changes: InsertableKnowledgeAgentChange[],
    trx?: KyselyTransaction,
  ): Promise<void> {
    if (changes.length === 0) return;
    const db = dbOrTx(this.db, trx);
    await db.insertInto('knowledgeAgentChanges').values(changes).execute();
  }

  async deleteChangesForSession(
    sessionId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .deleteFrom('knowledgeAgentChanges')
      .where('sessionId', '=', sessionId)
      .execute();
  }

  async listChangesForSession(
    sessionId: string,
  ): Promise<KnowledgeAgentChange[]> {
    return this.db
      .selectFrom('knowledgeAgentChanges')
      .selectAll()
      .where('sessionId', '=', sessionId)
      .orderBy('sortOrder', 'asc')
      .orderBy('id', 'asc')
      .execute();
  }

  async findChangeById(
    changeId: string,
    sessionId: string,
  ): Promise<KnowledgeAgentChange | undefined> {
    return this.db
      .selectFrom('knowledgeAgentChanges')
      .selectAll()
      .where('id', '=', changeId)
      .where('sessionId', '=', sessionId)
      .executeTakeFirst();
  }

  async updateChange(
    update: UpdatableKnowledgeAgentChange,
    changeId: string,
    sessionId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .updateTable('knowledgeAgentChanges')
      .set({ ...update, updatedAt: new Date() })
      .where('id', '=', changeId)
      .where('sessionId', '=', sessionId)
      .execute();
  }

  async setDecisionForChanges(
    changeIds: string[],
    sessionId: string,
    decision: string,
  ): Promise<void> {
    if (changeIds.length === 0) return;
    await this.db
      .updateTable('knowledgeAgentChanges')
      .set({ decision, updatedAt: new Date() })
      .where('sessionId', '=', sessionId)
      .where('id', 'in', changeIds)
      .execute();
  }
}
