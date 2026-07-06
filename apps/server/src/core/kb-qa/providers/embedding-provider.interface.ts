/**
 * Pluggable embedding backend. The default is a local, in-process model (no API
 * key, no data leaves the server). Swap the DI binding (see kb-qa.module.ts) to
 * use a hosted provider (Voyage, OpenAI) without touching the retrieval code.
 *
 * Implementations MUST L2-normalize their output so cosine similarity == dot
 * product, matching the pgvector `vector_cosine_ops` index.
 */
export interface EmbeddingProvider {
  /** Identifier stored alongside each vector (model_name), so a later model
   *  switch can detect and re-embed stale rows. */
  readonly modelName: string;
  /** Vector width — must match the `vector(N)` column in the migration. */
  readonly dimensions: number;

  /** Embed passages for storage. */
  embedDocuments(texts: string[]): Promise<number[][]>;
  /** Embed a single search query. */
  embedQuery(text: string): Promise<number[]>;
}
