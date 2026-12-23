import { posix } from 'node:path';
import { Transform } from 'node:stream';

export const MAX_ENTRIES = 20_000;
export const MAX_EXTRACTED_BYTES = 200 * 1024 * 1024; // 200 Mo

export class ArchiveLimitError extends Error {}
export class UnsafeArchiveError extends Error {}

export type EntryVerdict = 'extract' | 'skip' | 'reject';

export function isSafeEntryPath(entryPath: string): boolean {
  if (entryPath.length === 0 || entryPath.length > 1024) return false;
  if (entryPath.includes('\0') || entryPath.includes('\\')) return false;
  if (posix.isAbsolute(entryPath) || /^[a-zA-Z]:/.test(entryPath)) return false;
  return !entryPath.split('/').includes('..');
}

export function classifyEntry(entryPath: string, type: string): EntryVerdict {
  if (!isSafeEntryPath(entryPath)) return 'reject';
  return type === 'File' || type === 'Directory' ? 'extract' : 'skip';
}

export function createByteLimiter(maxBytes: number): Transform {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      if (total > maxBytes) {
        callback(
          new ArchiveLimitError(
            'Archive trop volumineuse : flux décompressé au-dessus de la limite',
          ),
        );
        return;
      }
      callback(null, chunk);
    },
  });
}

export class ArchiveBudget {
  private entries = 0;
  private bytes = 0;

  constructor(
    private readonly maxEntries = MAX_ENTRIES,
    private readonly maxBytes = MAX_EXTRACTED_BYTES,
  ) {}

  add(size: number): void {
    if (!Number.isFinite(size) || size < 0) {
      throw new ArchiveLimitError(
        'Archive invalide : taille d’entrée incorrecte',
      );
    }
    this.entries += 1;
    this.bytes += size;
    if (this.entries > this.maxEntries) {
      throw new ArchiveLimitError(
        `Archive trop volumineuse : plus de ${this.maxEntries} entrées`,
      );
    }
    if (this.bytes > this.maxBytes) {
      throw new ArchiveLimitError(
        'Archive trop volumineuse : taille décompressée au-dessus de la limite',
      );
    }
  }
}
