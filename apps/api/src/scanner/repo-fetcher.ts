import { Injectable, Logger } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { RepoRef } from '../scans/scans.repository';
import { ArchiveLimitError, UnsafeArchiveError } from './archive-safety';
import { extractArchive } from './extract-archive';
import { buildArchiveUrl } from './repo-archive-url';

export class RepoFetchError extends Error {}

const DOWNLOAD_TIMEOUT_MS = 60_000;

@Injectable()
export class RepoFetcher {
  private readonly logger = new Logger(RepoFetcher.name);

  async withRepository<T>(
    ref: RepoRef,
    work: (dir: string) => Promise<T>,
  ): Promise<T> {
    const url = buildArchiveUrl(ref);
    const dir = await mkdtemp(join(tmpdir(), 'repoguard-'));
    try {
      await this.download(url, dir);
      return await work(dir);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch((error) =>
        this.logger.warn(`Nettoyage impossible : ${(error as Error).message}`),
      );
    }
  }

  private async download(url: string, dir: string): Promise<void> {
    const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': 'repoguard' },
        redirect: 'manual',
        signal: timeout,
      });
    } catch {
      throw new RepoFetchError('Téléchargement impossible');
    }
    if (res.status !== 200 || !res.body) {
      throw new RepoFetchError(`Téléchargement refusé (${res.status})`);
    }

    try {
      const body = Readable.fromWeb(res.body as unknown as WebReadableStream);
      await extractArchive(body, dir, undefined, timeout);
    } catch (error) {
      if (
        error instanceof ArchiveLimitError ||
        error instanceof UnsafeArchiveError
      )
        throw error;
      throw new RepoFetchError(
        'Archive illisible ou téléchargement interrompu',
      );
    }
  }
}
