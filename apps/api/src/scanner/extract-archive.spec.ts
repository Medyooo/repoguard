import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { tarEntry, tgz } from '../../test/helpers/tar-fixture';
import { ArchiveLimitError, UnsafeArchiveError } from './archive-safety';
import { extractArchive } from './extract-archive';

/** Enregistrement PAX valide : "<longueur totale> clé=valeur\n" (la longueur se compte elle-même). */
function paxRecord(key: string, value: string): string {
  const rest = ` ${key}=${value}\n`;
  let length = rest.length + 1;
  while (String(length).length + rest.length !== length) {
    length = String(length).length + rest.length;
  }
  return `${length}${rest}`;
}

describe('extractArchive', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'repoguard-test-'));
    dir = join(root, 'out');
    mkdirSync(dir);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const run = (
    archive: Buffer,
    limits?: { maxEntries: number; maxBytes: number },
  ) => extractArchive(Readable.from([archive]), dir, limits);

  it('extrait les fichiers et retire le dossier racine (strip)', async () => {
    await run(
      tgz(
        tarEntry('repo-sha/', '', 'dir'),
        tarEntry('repo-sha/a.txt', 'hello'),
        tarEntry('repo-sha/src/', '', 'dir'),
        tarEntry('repo-sha/src/b.txt', 'world'),
      ),
    );

    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('hello');
    expect(readFileSync(join(dir, 'src', 'b.txt'), 'utf8')).toBe('world');
  });

  it('accepte un nom qui commence par deux points (ce n’est pas un "..")', async () => {
    await run(tgz(tarEntry('repo-sha/..hidden', 'ok')));
    expect(readFileSync(join(dir, '..hidden'), 'utf8')).toBe('ok');
  });

  it('ignore les liens symboliques et les liens durs', async () => {
    await run(
      tgz(
        tarEntry('repo-sha/ok.txt', 'ok'),
        tarEntry('repo-sha/sym', '', 'symlink', '/etc/passwd'),
        tarEntry('repo-sha/hard', '', 'hardlink', 'repo-sha/ok.txt'),
      ),
    );

    expect(readdirSync(dir).sort()).toEqual(['ok.txt']);
  });

  it('refuse une entrée avec ".." et n’écrit rien en dehors du dossier', async () => {
    await expect(
      run(tgz(tarEntry('repo-sha/../../evil.txt', 'pwned'))),
    ).rejects.toBeInstanceOf(UnsafeArchiveError);

    expect(existsSync(join(root, 'evil.txt'))).toBe(false);
    expect(existsSync(join(dir, 'evil.txt'))).toBe(false);
  });

  it('refuse un chemin absolu', async () => {
    await expect(
      run(tgz(tarEntry('/tmp/evil.txt', 'pwned'))),
    ).rejects.toBeInstanceOf(UnsafeArchiveError);
  });

  it('refuse une archive avec trop d’entrées', async () => {
    const archive = tgz(
      tarEntry('repo-sha/1.txt', 'a'),
      tarEntry('repo-sha/2.txt', 'b'),
      tarEntry('repo-sha/3.txt', 'c'),
    );

    await expect(
      run(archive, { maxEntries: 2, maxBytes: 1_000_000 }),
    ).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it('refuse une archive qui annonce trop d’octets', async () => {
    const archive = tgz(tarEntry('repo-sha/big.txt', 'x'.repeat(100)));

    await expect(
      run(archive, { maxEntries: 10, maxBytes: 50 }),
    ).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it('coupe une bombe de décompression (métadonnées non comptées par le budget)', async () => {
    const pax = () =>
      tarEntry(
        'repo-sha/PaxHeader',
        paxRecord('comment', 'a'.repeat(600_000)),
        'pax',
      );
    const bomb = tgz(
      pax(),
      tarEntry('repo-sha/1.txt', 'a'),
      pax(),
      tarEntry('repo-sha/2.txt', 'a'),
      pax(),
      tarEntry('repo-sha/3.txt', 'a'),
    );
    expect(bomb.length).toBeLessThan(20_000); // minuscule une fois compressée

    await expect(
      run(bomb, { maxEntries: 10, maxBytes: 1_000 }),
    ).rejects.toBeInstanceOf(ArchiveLimitError);
  });

  it('libère la source une fois l’extraction terminée', async () => {
    const source = Readable.from([tgz(tarEntry('repo-sha/a.txt', 'ok'))]);

    await extractArchive(source, dir);

    expect(source.destroyed).toBe(true);
  });

  it('échoue sur une archive tronquée', async () => {
    const full = tgz(tarEntry('repo-sha/a.txt', 'x'.repeat(5_000)));
    const truncated = full.subarray(0, Math.floor(full.length / 2));

    await expect(run(truncated)).rejects.toBeDefined();
  });
});
