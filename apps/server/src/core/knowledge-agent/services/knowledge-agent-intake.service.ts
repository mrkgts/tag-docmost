import { Injectable, Logger } from '@nestjs/common';
import * as path from 'path';
import * as mammoth from 'mammoth';
import { ImportService } from '../../../integrations/import/services/import.service';
import { jsonToText } from '../../../collaboration/collaboration.util';

// pdf-parse ships no types; require lazily so a missing/edge case in one file
// never crashes the whole intake.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse');

export interface IntakeFile {
  fileName: string;
  buffer: Buffer;
}

export interface ExtractedFile {
  fileName: string;
  fileExt: string;
  extractedText: string;
  charCount: number;
  error?: string;
}

export const KA_ALLOWED_EXTENSIONS = [
  '.txt',
  '.md',
  '.markdown',
  '.html',
  '.htm',
  '.docx',
  '.pdf',
];

/** Hard limit on extracted text per file (defends against decompression
 *  bombs whose expanded text vastly exceeds the 30 MB upload cap). */
const MAX_EXTRACTED_CHARS = 500_000;
/** Combined cap across all files + pasted text sent to the LLM. */
const MAX_CORPUS_CHARS = 1_500_000;
/** Wall-clock budget for parsing a single file (docx/pdf can hang on crafted
 *  input); the parse runs inline on the request thread. */
const EXTRACT_TIMEOUT_MS = 20_000;

async function withTimeout<T>(
  p: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms,
    );
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

@Injectable()
export class KnowledgeAgentIntakeService {
  private readonly logger = new Logger(KnowledgeAgentIntakeService.name);

  constructor(private readonly importService: ImportService) {}

  async extractFiles(files: IntakeFile[]): Promise<ExtractedFile[]> {
    const results: ExtractedFile[] = [];

    for (const file of files) {
      const ext = path.extname(file.fileName).toLowerCase();
      try {
        const raw = await withTimeout(
          this.extractOne(ext, file.buffer),
          EXTRACT_TIMEOUT_MS,
          `extract ${ext}`,
        );
        // Defensively cap the extracted text so a highly-compressible file
        // (zip/decompression bomb) can't blow up memory or the LLM context.
        const text =
          raw.length > MAX_EXTRACTED_CHARS
            ? raw.slice(0, MAX_EXTRACTED_CHARS)
            : raw;
        results.push({
          fileName: file.fileName,
          fileExt: ext,
          extractedText: text,
          charCount: text.length,
        });
      } catch (err: any) {
        this.logger.warn(
          `Failed to extract "${file.fileName}": ${err?.message}`,
        );
        results.push({
          fileName: file.fileName,
          fileExt: ext,
          extractedText: '',
          charCount: 0,
          error: err?.message ?? 'extraction failed',
        });
      }
    }

    return results;
  }

  private async extractOne(ext: string, buffer: Buffer): Promise<string> {
    switch (ext) {
      case '.txt':
      case '.md':
      case '.markdown':
        return buffer.toString('utf8');
      case '.html':
      case '.htm': {
        const pmJson = await this.importService.processHTML(
          buffer.toString('utf8'),
        );
        return jsonToText(pmJson);
      }
      case '.docx': {
        const { value } = await mammoth.extractRawText({ buffer });
        return value ?? '';
      }
      case '.pdf': {
        const data = await pdfParse(buffer);
        return data?.text ?? '';
      }
      default:
        throw new Error(`Unsupported file type: ${ext}`);
    }
  }

  /** Build the single text corpus fed to the agent. */
  buildCorpus(pasteText: string | null, files: ExtractedFile[]): string {
    const parts: string[] = [];
    if (pasteText && pasteText.trim().length > 0) {
      parts.push(`# Pasted notes\n\n${pasteText.trim()}`);
    }
    for (const f of files) {
      if (f.extractedText.trim().length > 0) {
        parts.push(`# File: ${f.fileName}\n\n${f.extractedText.trim()}`);
      }
    }
    const corpus = parts.join('\n\n=====\n\n');
    // Final guard: bound the total text handed to the LLM regardless of how
    // many files were combined.
    return corpus.length > MAX_CORPUS_CHARS
      ? corpus.slice(0, MAX_CORPUS_CHARS)
      : corpus;
  }
}
