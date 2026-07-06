export interface TextChunk {
  content: string;
  index: number;
  start: number;
  length: number;
}

const DEFAULT_CHUNK_CHARS = 1200; // ~300 tokens
const DEFAULT_OVERLAP_CHARS = 200;

/**
 * Split page Markdown into overlapping character chunks, preferring to break on
 * paragraph/heading boundaries so a chunk stays semantically whole. Offsets are
 * preserved (start/length) so a retrieved chunk can be traced back to the page.
 *
 * Deliberately simple + dependency-free; good enough for retrieval where the
 * chunk is only a locator + prompt context, not a display artifact.
 */
export function chunkMarkdown(
  md: string,
  opts: { chunkChars?: number; overlapChars?: number } = {},
): TextChunk[] {
  const chunkChars = opts.chunkChars ?? DEFAULT_CHUNK_CHARS;
  const overlap = opts.overlapChars ?? DEFAULT_OVERLAP_CHARS;
  const text = md ?? '';
  if (text.trim().length === 0) return [];
  if (text.length <= chunkChars) {
    return [{ content: text.trim(), index: 0, start: 0, length: text.length }];
  }

  const chunks: TextChunk[] = [];
  let start = 0;
  let index = 0;

  while (start < text.length) {
    let end = Math.min(start + chunkChars, text.length);

    // If we're not at the very end, try to back up to a clean boundary
    // (paragraph break, then newline, then sentence) within the overlap window.
    if (end < text.length) {
      const window = text.slice(start, end);
      const boundary =
        lastIndexOfAny(window, ['\n\n', '\n', '. ']) ?? window.length;
      // Only snap back if the boundary keeps a reasonable chunk size.
      if (boundary > chunkChars * 0.5) {
        end = start + boundary;
      }
    }

    const raw = text.slice(start, end);
    const content = raw.trim();
    if (content.length > 0) {
      chunks.push({ content, index, start, length: end - start });
      index += 1;
    }

    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}

function lastIndexOfAny(s: string, needles: string[]): number | null {
  let best: number | null = null;
  for (const n of needles) {
    const i = s.lastIndexOf(n);
    if (i > (best ?? -1)) best = i + n.length;
  }
  return best;
}
