import { Kysely } from 'kysely';

// Adds support for proposing a whole page hierarchy in one go: a newly created
// page carries a local `temp_id`, and other newly created pages reference it via
// `parent_temp_id` so they are nested under it at apply time. These are plain
// strings (not FKs) because the referenced parent does not exist yet at proposal
// time; they are resolved to real page ids during apply.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('knowledge_agent_changes')
    .addColumn('temp_id', 'varchar')
    .addColumn('parent_temp_id', 'varchar')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('knowledge_agent_changes')
    .dropColumn('temp_id')
    .dropColumn('parent_temp_id')
    .execute();
}
