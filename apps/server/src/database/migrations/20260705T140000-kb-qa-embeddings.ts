import { type Kysely, sql } from 'kysely';

/**
 * "Ask TAG KB" (RAG Q&A) — page embeddings storage.
 *
 * Creates the `page_embeddings` table (its TS type already existed but no table
 * backed it) and enables the pgvector extension. Vectors are stored per content
 * chunk so retrieval can return the most relevant passage, not a whole page.
 *
 * Dimension is fixed to 384 (the default local model, multilingual-e5-small).
 * Switching to a wider model (e.g. Voyage 1024, OpenAI 1536) requires a new
 * migration that recreates the column at the new width + a re-embed.
 */
const EMBEDDING_DIM = 384;

export async function up(db: Kysely<any>): Promise<void> {
  // Requires a Postgres image that bundles pgvector (see docker-compose).
  await sql`CREATE EXTENSION IF NOT EXISTS vector`.execute(db);

  await db.schema
    .createTable('page_embeddings')
    .ifNotExists()
    .addColumn('id', 'uuid', (col) =>
      col.primaryKey().defaultTo(sql`gen_uuid_v7()`),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.references('pages.id').onDelete('cascade').notNull(),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.references('spaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.references('workspaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('attachment_id', 'uuid', (col) =>
      col.references('attachments.id').onDelete('cascade'),
    )
    .addColumn('model_name', 'varchar', (col) => col.notNull())
    .addColumn('model_dimensions', 'integer', (col) => col.notNull())
    .addColumn('embedding', sql`vector(${sql.raw(String(EMBEDDING_DIM))})`, (col) =>
      col.notNull(),
    )
    .addColumn('chunk_index', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('chunk_start', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('chunk_length', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('content', 'text', (col) => col)
    .addColumn('metadata', 'jsonb', (col) => col.defaultTo(sql`'{}'::jsonb`))
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('deleted_at', 'timestamptz', (col) => col)
    .execute();

  // All chunks for a page are deleted+reinserted when the page changes.
  await db.schema
    .createIndex('idx_page_embeddings_page')
    .ifNotExists()
    .on('page_embeddings')
    .column('page_id')
    .execute();

  // Retrieval always filters by workspace + space before ranking.
  await db.schema
    .createIndex('idx_page_embeddings_workspace_space')
    .ifNotExists()
    .on('page_embeddings')
    .columns(['workspace_id', 'space_id'])
    .execute();

  // Approximate-nearest-neighbour index for cosine similarity search.
  await sql`
    CREATE INDEX IF NOT EXISTS idx_page_embeddings_vector
      ON page_embeddings USING hnsw (embedding vector_cosine_ops)
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('page_embeddings').ifExists().execute();
  // Leave the `vector` extension in place — other objects may rely on it.
}
