import { Injectable, Logger } from '@nestjs/common';
import { EmbeddingProvider } from './embedding-provider.interface';

/**
 * Local, in-process embedding model via `@huggingface/transformers` (ONNX/WASM,
 * no native build, no API key). Default model: multilingual-e5-small (384-dim)
 * — multilingual matters for TAG's mixed NL/FR/EN content.
 *
 * The heavy library + model are loaded lazily on first use so the server boots
 * instantly and pays the ~one-off model download only when Q&A is first used.
 *
 * e5 models are asymmetric: passages must be prefixed "passage: " and queries
 * "query: ". Pooling is mean + L2-normalize so cosine == dot product.
 */
@Injectable()
export class LocalEmbeddingProvider implements EmbeddingProvider {
  private readonly logger = new Logger(LocalEmbeddingProvider.name);
  readonly modelName =
    process.env.KB_QA_EMBEDDING_MODEL ?? 'Xenova/multilingual-e5-small';
  readonly dimensions = 384;

  // Loaded lazily; typed loosely to avoid a hard build-time dependency on the
  // library's types (the package is an optional/runtime dep).
  private extractorPromise: Promise<any> | null = null;

  private async getExtractor(): Promise<any> {
    if (!this.extractorPromise) {
      this.extractorPromise = (async () => {
        this.logger.log(`Loading local embedding model ${this.modelName}…`);
        // Dynamic import keeps the (large) library out of the boot path. The
        // specifier is held in a variable so the type-checker doesn't hard-fail
        // if the optional package isn't installed in a given environment.
        const pkg = '@huggingface/transformers';
        const mod: any = await import(pkg);
        const extractor = await mod.pipeline('feature-extraction', this.modelName);
        this.logger.log('Local embedding model ready.');
        return extractor;
      })().catch((err) => {
        // Reset so a transient failure (e.g. first-run download) can retry.
        this.extractorPromise = null;
        throw err;
      });
    }
    return this.extractorPromise;
  }

  private async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const extractor = await this.getExtractor();
    const output = await extractor(texts, {
      pooling: 'mean',
      normalize: true,
    });
    // transformers.js returns a Tensor with .tolist() → number[][].
    const list: number[][] = output.tolist();
    return list;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return this.embed(texts.map((t) => `passage: ${t}`));
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vec] = await this.embed([`query: ${text}`]);
    return vec;
  }
}
