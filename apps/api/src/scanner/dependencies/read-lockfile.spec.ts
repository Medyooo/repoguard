import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LockfileError, MAX_LOCKFILE_BYTES } from './parse-lockfile';
import { readPackageLock } from './read-lockfile';

describe('readPackageLock', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'repoguard-lock-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('lit le contenu du package-lock.json', async () => {
    writeFileSync(join(dir, 'package-lock.json'), '{"lockfileVersion":3}');

    await expect(readPackageLock(dir)).resolves.toBe('{"lockfileVersion":3}');
  });

  it('renvoie null quand il n’y a pas de package-lock.json', async () => {
    await expect(readPackageLock(dir)).resolves.toBeNull();
  });

  it('renvoie null pour un lien symbolique, sans lire sa cible', async () => {
    const secret = join(dir, 'secret.txt');
    writeFileSync(secret, 'mot de passe');
    symlinkSync(secret, join(dir, 'package-lock.json'));

    await expect(readPackageLock(dir)).resolves.toBeNull();
  });

  it('renvoie null si package-lock.json est un dossier', async () => {
    mkdirSync(join(dir, 'package-lock.json'));

    await expect(readPackageLock(dir)).resolves.toBeNull();
  });

  it('refuse un fichier trop gros AVANT de le lire', async () => {
    writeFileSync(
      join(dir, 'package-lock.json'),
      Buffer.alloc(MAX_LOCKFILE_BYTES + 1),
    );

    await expect(readPackageLock(dir)).rejects.toBeInstanceOf(LockfileError);
  });

  it('accepte un fichier à la limite exacte', async () => {
    writeFileSync(
      join(dir, 'package-lock.json'),
      Buffer.alloc(MAX_LOCKFILE_BYTES, 'a'),
    );

    await expect(readPackageLock(dir)).resolves.toHaveLength(
      MAX_LOCKFILE_BYTES,
    );
  });
});
