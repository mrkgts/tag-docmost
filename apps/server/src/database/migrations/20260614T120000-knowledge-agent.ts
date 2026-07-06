import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('knowledge_agent_sessions')
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.notNull().references('spaces.id').onDelete('cascade'),
    )
    .addColumn('creator_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('status', 'varchar', (col) => col.notNull().defaultTo('intake'))
    .addColumn('title', 'varchar')
    .addColumn('input_text', 'text')
    .addColumn('input_files', 'jsonb')
    .addColumn('report', 'jsonb')
    .addColumn('questions', 'jsonb')
    .addColumn('answers', 'jsonb')
    .addColumn('agent_version', 'varchar')
    .addColumn('error', 'text')
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createTable('knowledge_agent_changes')
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('session_id', 'uuid', (col) =>
      col
        .notNull()
        .references('knowledge_agent_sessions.id')
        .onDelete('cascade'),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.notNull().references('spaces.id').onDelete('cascade'),
    )
    .addColumn('change_type', 'varchar', (col) => col.notNull())
    .addColumn('target_page_id', 'uuid', (col) =>
      col.references('pages.id').onDelete('set null'),
    )
    .addColumn('target_parent_page_id', 'uuid', (col) =>
      col.references('pages.id').onDelete('set null'),
    )
    .addColumn('title', 'varchar')
    .addColumn('proposed_content_md', 'text')
    .addColumn('original_content_md', 'text')
    .addColumn('rationale', 'text')
    .addColumn('confidence', 'varchar')
    .addColumn('decision', 'varchar', (col) =>
      col.notNull().defaultTo('pending'),
    )
    .addColumn('was_edited', 'boolean', (col) =>
      col.notNull().defaultTo(false),
    )
    .addColumn('apply_status', 'varchar')
    .addColumn('applied_page_id', 'uuid', (col) =>
      col.references('pages.id').onDelete('set null'),
    )
    .addColumn('apply_error', 'text')
    .addColumn('sort_order', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_knowledge_agent_sessions_workspace_space')
    .ifNotExists()
    .on('knowledge_agent_sessions')
    .columns(['workspace_id', 'space_id', 'id desc'])
    .execute();

  await db.schema
    .createIndex('idx_knowledge_agent_sessions_creator')
    .ifNotExists()
    .on('knowledge_agent_sessions')
    .columns(['creator_id', 'id desc'])
    .execute();

  await db.schema
    .createIndex('idx_knowledge_agent_sessions_status')
    .ifNotExists()
    .on('knowledge_agent_sessions')
    .column('status')
    .execute();

  await db.schema
    .createIndex('idx_knowledge_agent_changes_session')
    .ifNotExists()
    .on('knowledge_agent_changes')
    .columns(['session_id', 'sort_order', 'id'])
    .execute();

  await db.schema
    .createIndex('idx_knowledge_agent_changes_session_decision')
    .ifNotExists()
    .on('knowledge_agent_changes')
    .columns(['session_id', 'decision'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('knowledge_agent_changes').ifExists().execute();
  await db.schema.dropTable('knowledge_agent_sessions').ifExists().execute();
}
