import { pipeline } from 'node:stream';
import type { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { extract } from 'tar';
import type { ReadEntry } from 'tar';
import {
  ArchiveBudget,
  MAX_ENTRIES,
  MAX_EXTRACTED_BYTES,
  UnsafeArchiveError,
  classifyEntry,
  createByteLimiter,
} from './archive-safety';

export interface ExtractLimits {
  maxEntries: number;
  maxBytes: number;
}

const DEFAULT_LIMITS: ExtractLimits = {
  maxEntries: MAX_ENTRIES,
  maxBytes: MAX_EXTRACTED_BYTES,
};

// Marge pour les en-têtes tar (512 o/entrée) + le padding
const STREAM_SLACK = 1024 * 1024;

export async function extractArchive(
  source: Readable,
  dir: string,
  limits: ExtractLimits = DEFAULT_LIMITS,
  signal?: AbortSignal,
): Promise<void> {
  const budget = new ArchiveBudget(limits.maxEntries, limits.maxBytes);
  let violation: Error | undefined;

  // source -> gunzip -> limiteur d'octets réels ; le dernier maillon est lu par tar
  const input = pipeline(
    source,
    createGunzip(),
    createByteLimiter(
      limits.maxBytes + limits.maxEntries * 1024 + STREAM_SLACK,
    ),
    () => {}, // les erreurs arrivent via `input` (destroyed) et sont relues plus bas
  );

  // Arrêt d'urgence : on mémorise la PREMIÈRE cause et on coupe le flux
  const stop = (error: Error): void => {
    violation ??= error;
    input.destroy(error);
  };

  signal?.addEventListener(
    'abort',
    () => stop(new Error('Extraction annulée')),
    { once: true },
  );

  try {
    await extract({
      input,
      cwd: dir,
      strip: 1,
      preserveOwner: false,
      filter: (entryPath: string, entry: ReadEntry) => {
        try {
          const verdict = classifyEntry(entryPath, entry.type);
          if (verdict === 'reject') {
            throw new UnsafeArchiveError(
              'Archive refusée : chemin d’entrée dangereux',
            );
          }
          budget.add(entry.size ?? 0);
          return verdict === 'extract';
        } catch (error) {
          stop(error as Error);
          return false;
        }
      },
    });
  } catch (error) {
    throw violation ?? error;
  } finally {
    input.destroy();
    
  }

  if (violation) throw violation;
}
