import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  ArchiveBudget,
  ArchiveLimitError,
  classifyEntry,
  isSafeEntryPath,
  createByteLimiter,
} from './archive-safety';

describe('isSafeEntryPath', () => {
  it.each([
    'repo-abc/src/index.ts',
    'repo-abc/',
    './a/b',
    'a//b',
    'repo/..hidden',
    'repo/a..b',
    'repo/.gitignore',
  ])('accepte "%s"', (p) => {
    expect(isSafeEntryPath(p)).toBe(true);
  });

  it.each([
    '/etc/passwd',
    '../x',
    'a/../../x',
    'a/..',
    'C:/Windows/x',
    'a\\b',
    'a\0b',
    '',
    'x'.repeat(1025),
  ])('refuse "%s"', (p) => {
    expect(isSafeEntryPath(p)).toBe(false);
  });
});

describe('classifyEntry', () => {
  it.each(['File', 'Directory'])('extrait un %s sûr', (type) => {
    expect(classifyEntry('repo/a', type)).toBe('extract');
  });

  it.each(['SymbolicLink', 'Link', 'CharacterDevice', 'BlockDevice', 'FIFO'])(
    'saute un %s au chemin sûr, sans l’extraire',
    (type) => {
      expect(classifyEntry('repo/a', type)).toBe('skip');
    },
  );

  it.each(['File', 'Directory', 'SymbolicLink', 'Link'])(
    'rejette un %s dont le chemin s’échappe',
    (type) => {
      expect(classifyEntry('../evil', type)).toBe('reject');
      expect(classifyEntry('/etc/passwd', type)).toBe('reject');
    },
  );
});

describe('ArchiveBudget', () => {
  it('accepte jusqu’à la limite exacte', () => {
    const budget = new ArchiveBudget(2, 100);
    expect(() => {
      budget.add(50);
      budget.add(50);
    }).not.toThrow();
  });

  it('refuse une entrée de trop', () => {
    const budget = new ArchiveBudget(2, 1000);
    budget.add(1);
    budget.add(1);
    expect(() => budget.add(1)).toThrow(ArchiveLimitError);
  });

  it('refuse un octet de trop', () => {
    const budget = new ArchiveBudget(10, 100);
    budget.add(100);
    expect(() => budget.add(1)).toThrow(ArchiveLimitError);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuse la taille %s',
    (size) => {
      expect(() => new ArchiveBudget().add(size)).toThrow(ArchiveLimitError);
    },
  );
});
describe('createByteLimiter', () => {
  const sink = () => new Writable({ write: (_c, _e, cb) => cb() });
  const source = (n: number) =>
    Readable.from([Buffer.alloc(n)], { objectMode: false });

  it('laisse passer jusqu’à la limite exacte', async () => {
    await expect(
      pipeline(source(10), createByteLimiter(10), sink()),
    ).resolves.toBeUndefined();
  });

  it('échoue au-delà de la limite', async () => {
    await expect(
      pipeline(source(11), createByteLimiter(10), sink()),
    ).rejects.toThrow(ArchiveLimitError);
  });
});
