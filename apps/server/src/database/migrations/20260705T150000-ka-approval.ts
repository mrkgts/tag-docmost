import { type Kysely, sql } from 'kysely';

/**
 * Maker-checker approval for Knowledge Agent sessions: an optional second-person
 * sign-off before a proposed change-set can be applied.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('knowledge_agent_sessions')
    .addColumn('approval_status', 'varchar', (col) =>
      col.notNull().defaultTo('not_required'),
    )
    .addColumn('reviewer_id', 'uuid', (col) =>
      col.references('users.id').onDelete('set null'),
    )
    .addColumn('review_note', 'text')
    .addColumn('submitted_at', 'timestamptz')
    .addColumn('reviewed_at', 'timestamptz')
    .execute();

  await db.schema
    .createIndex('idx_knowledge_agent_sessions_approval')
    .ifNotExists()
    .on('knowledge_agent_sessions')
    .columns(['workspace_id', 'approval_status'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('knowledge_agent_sessions')
    .dropColumn('approval_status')
    .dropColumn('reviewer_id')
    .dropColumn('review_note')
    .dropColumn('submitted_at')
    .dropColumn('reviewed_at')
    .execute();
}
