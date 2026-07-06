import { Json, Timestamp, Generated } from '@docmost/db/types/db';

// embeddings type
export interface PageEmbeddings {
  id: Generated<string>;
  pageId: string;
  spaceId: string;
  modelName: string;
  modelDimensions: number;
  workspaceId: string;
  attachmentId: string | null;
  // Stored as a pgvector `vector` column; represented as a number[] in app code
  // and serialized to the pgvector text form ('[1,2,3]') at the repo boundary.
  embedding: number[];
  content: string | null;
  chunkIndex: Generated<number>;
  chunkStart: Generated<number>;
  chunkLength: Generated<number>;
  metadata: Generated<Json>;
  createdAt: Generated<Timestamp>;
  updatedAt: Generated<Timestamp>;
  deletedAt: Timestamp | null;
}
