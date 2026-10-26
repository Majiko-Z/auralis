import { importAudio } from "../api";
import type { ImportResult } from "../types";

export const IMPORT_CHUNK_SIZE = 8;

export function chunkPaths(paths: string[], size = IMPORT_CHUNK_SIZE): string[][] {
  const safeSize = Math.max(1, Math.floor(size));
  const chunks: string[][] = [];
  for (let index = 0; index < paths.length; index += safeSize) {
    chunks.push(paths.slice(index, index + safeSize));
  }
  return chunks;
}

export interface ImportProgress {
  done: number;
  total: number;
}

export async function importPathsInChunks(
  paths: string[],
  assignSlots: boolean,
  onProgress: (progress: ImportProgress) => void,
  isCancelled: () => boolean,
): Promise<ImportResult> {
  const chunks = chunkPaths(paths);
  let imported = 0;
  let unassigned = 0;
  const errors: string[] = [];
  let board: ImportResult["board"] = { slots: [], soundCount: 0 };
  let done = 0;

  for (const chunk of chunks) {
    if (isCancelled()) break;
    const result = await importAudio(chunk, assignSlots);
    imported += result.imported;
    unassigned += result.unassigned;
    errors.push(...result.errors);
    board = result.board;
    done += chunk.length;
    onProgress({ done: Math.min(done, paths.length), total: paths.length });
  }

  return { board, imported, unassigned, errors };
}
