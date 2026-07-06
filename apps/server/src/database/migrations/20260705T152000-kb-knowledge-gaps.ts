import { type Kysely, sql } from 'kysely';

/** Knowledge-Gap backlog — questions the KB couldn't answer, for the steward. */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('kb_knowledge_gaps')
    .ifNotExists()
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.references('workspaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.references('spaces.id').onDelete('set null'),
    )
    .addColumn('creator_id', 'uuid', (col) =>
      col.references('users.id').onDelete('set null'),
    )
    .addColumn('question', 'text', (col) => col.notNull())
    .addColumn('source', 'varchar', (col) => col.notNull().defaultTo('manual'))
    .addColumn('status', 'varchar', (col) => col.notNull().defaultTo('open'))
    .addColumn('note', 'text')
    .addColumn('session_id', 'uuid', (col) =>
      col.references('knowledge_agent_sessions.id').onDelete('set null'),
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_kb_knowledge_gaps_workspace_status')
    .ifNotExists()
    .on('kb_knowledge_gaps')
    .columns(['workspace_id', 'status', 'id desc'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('kb_knowledge_gaps').ifExists().execute();
}
