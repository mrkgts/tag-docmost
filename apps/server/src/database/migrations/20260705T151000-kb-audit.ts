import { type Kysely, sql } from 'kysely';

/** Steward Rounds — proactive KB health audit runs + findings. */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('kb_audit_runs')
    .ifNotExists()
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.references('workspaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.references('spaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('creator_id', 'uuid', (col) =>
      col.references('users.id').onDelete('cascade').notNull(),
    )
    .addColumn('status', 'varchar', (col) => col.notNull().defaultTo('running'))
    .addColumn('summary', 'text')
    .addColumn('findings_count', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('error', 'text')
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_kb_audit_runs_workspace_space')
    .ifNotExists()
    .on('kb_audit_runs')
    .columns(['workspace_id', 'space_id', 'id desc'])
    .execute();

  await db.schema
    .createTable('kb_audit_findings')
    .ifNotExists()
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('run_id', 'uuid', (col) =>
      col.references('kb_audit_runs.id').onDelete('cascade').notNull(),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.references('workspaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.references('spaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.references('pages.id').onDelete('set null'),
    )
    .addColumn('page_slug_id', 'varchar')
    .addColumn('kind', 'varchar', (col) => col.notNull())
    .addColumn('severity', 'varchar', (col) => col.notNull().defaultTo('medium'))
    .addColumn('detail', 'text', (col) => col.notNull())
    .addColumn('suggested_action', 'text')
    .addColumn('status', 'varchar', (col) => col.notNull().defaultTo('open'))
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createIndex('idx_kb_audit_findings_run')
    .ifNotExists()
    .on('kb_audit_findings')
    .columns(['run_id', 'status'])
    .execute();

  await db.schema
    .createIndex('idx_kb_audit_findings_space_status')
    .ifNotExists()
    .on('kb_audit_findings')
    .columns(['workspace_id', 'space_id', 'status'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('kb_audit_findings').ifExists().execute();
  await db.schema.dropTable('kb_audit_runs').ifExists().execute();
}
