import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { Insertable, Selectable, Updateable } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import {
  KbAuditFindings,
  KbAuditRuns,
} from '@docmost/db/types/steward.types';

export type AuditRun = Selectable<KbAuditRuns>;
export type AuditFindingRow = Selectable<KbAuditFindings>;

@Injectable()
export class KbAuditRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async insertRun(
    run: Insertable<KbAuditRuns>,
  ): Promise<AuditRun> {
    return this.db
      .insertInto('kbAuditRuns')
      .values(run)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async updateRun(
    update: Updateable<KbAuditRuns>,
    runId: string,
  ): Promise<void> {
    await this.db
      .updateTable('kbAuditRuns')
      .set({ ...update, updatedAt: new Date() })
      .where('id', '=', runId)
      .execute();
  }

  async getRun(
    runId: string,
    workspaceId: string,
  ): Promise<AuditRun | undefined> {
    return this.db
      .selectFrom('kbAuditRuns')
      .selectAll()
      .where('id', '=', runId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  async listRuns(
    workspaceId: string,
    spaceId: string | undefined,
    limit = 20,
  ): Promise<AuditRun[]> {
    let q = this.db
      .selectFrom('kbAuditRuns')
      .selectAll()
      .where('workspaceId', '=', workspaceId);
    if (spaceId) q = q.where('spaceId', '=', spaceId);
    return q.orderBy('id', 'desc').limit(limit).execute();
  }

  async insertFindings(
    findings: Insertable<KbAuditFindings>[],
  ): Promise<void> {
    if (findings.length === 0) return;
    await this.db.insertInto('kbAuditFindings').values(findings).execute();
  }

  async listFindingsForRun(runId: string): Promise<AuditFindingRow[]> {
    return this.db
      .selectFrom('kbAuditFindings')
      .selectAll()
      .where('runId', '=', runId)
      .orderBy('severity', 'asc')
      .orderBy('id', 'asc')
      .execute();
  }

  async getFinding(
    findingId: string,
    workspaceId: string,
  ): Promise<AuditFindingRow | undefined> {
    return this.db
      .selectFrom('kbAuditFindings')
      .selectAll()
      .where('id', '=', findingId)
      .where('workspaceId', '=', workspaceId)
      .executeTakeFirst();
  }

  async setFindingStatus(
    findingId: string,
    workspaceId: string,
    status: string,
  ): Promise<void> {
    await this.db
      .updateTable('kbAuditFindings')
      .set({ status, updatedAt: new Date() })
      .where('id', '=', findingId)
      .where('workspaceId', '=', workspaceId)
      .execute();
  }
}
