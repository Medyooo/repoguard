import type { Stats } from 'node:fs';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LockfileError, MAX_LOCKFILE_BYTES } from './parse-lockfile';

const LOCKFILE_NAME = 'package-lock.json';


export async function readPackageLock(repoDir: string): Promise<string | null> {
  const path = join(repoDir, LOCKFILE_NAME);

  let stats: Stats;
  try {
    stats = await lstat(path); // lstat : ne suit PAS les liens symboliques
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }

  if (!stats.isFile()) return null;
  if (stats.size > MAX_LOCKFILE_BYTES) {
    throw new LockfileError('package-lock.json trop volumineux');
  }

  return readFile(path, 'utf8');
}
