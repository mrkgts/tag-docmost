import { Module } from '@nestjs/common';
import { KbQaController } from './kb-qa.controller';
import { KbQaService } from './services/kb-qa.service';
import { EmbeddingService } from './services/embedding.service';
import { RetrievalService } from './services/retrieval.service';
import { PageEmbeddingRepo } from './repos/page-embedding.repo';
import { LocalEmbeddingProvider } from './providers/local-embedding.provider';
import { EMBEDDING_PROVIDER } from './providers/kb-qa.tokens';
import { AiProviderModule } from '../../integrations/ai/ai-provider.module';
import { KbGapsModule } from '../kb-gaps/kb-gaps.module';

@Module({
  imports: [AiProviderModule, KbGapsModule],
  controllers: [KbQaController],
  providers: [
    KbQaService,
    EmbeddingService,
    RetrievalService,
    PageEmbeddingRepo,
    LocalEmbeddingProvider,
    // Embedding backend seam: swap this binding for a Voyage/OpenAI provider
    // without touching retrieval or the Q&A service.
    { provide: EMBEDDING_PROVIDER, useExisting: LocalEmbeddingProvider },
  ],
  exports: [EmbeddingService],
})
export class KbQaModule {}
