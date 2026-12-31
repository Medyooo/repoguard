import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DependencyScanner } from './dependency-scanner';
import { OsvClient, OsvError } from './osv/osv.client';
import type { DependencyVulnerabilities } from './osv/osv.types';

const lockfile = JSON.stringify({
  lockfileVersion: 3,
  packages: {
    '': {
      name: 'demo',
      dependencies: { lodash: '^4.17.20' },
      devDependencies: { jest: '^30.0.0' },
    },
    'node_modules/lodash': { version: '4.17.20' },
    'node_modules/jest': { version: '30.0.0', dev: true },
  },
});

describe('DependencyScanner', () => {
  let dir: string;
  let findVulnerabilities: jest.Mock<Promise<DependencyVulnerabilities[]>>;
  let scanner: DependencyScanner;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'repoguard-depscan-'));
    findVulnerabilities = jest.fn().mockResolvedValue([]);
    scanner = new DependencyScanner({
      findVulnerabilities,
    } as unknown as OsvClient);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const writeLock = (content: string): void =>
    writeFileSync(join(dir, 'package-lock.json'), content);

  it('envoie les dépendances du lockfile à OSV et renvoie les findings', async () => {
    writeLock(lockfile);
    findVulnerabilities.mockResolvedValue([
      {
        dependency: {
          ecosystem: 'npm',
          name: 'lodash',
          version: '4.17.20',
          dev: false,
          direct: true,
        },
        vulnerabilities: [
          {
            id: 'GHSA-aaaa',
            aliases: [],
            summary: 'Command injection',
            severity: 'high',
            fixedVersions: ['4.17.21'],
            url: 'https://osv.dev/vulnerability/GHSA-aaaa',
          },
        ],
      },
    ]);

    const result = await scanner.scan(dir);

    expect(findVulnerabilities).toHaveBeenCalledWith([
      {
        ecosystem: 'npm',
        name: 'lodash',
        version: '4.17.20',
        dev: false,
        direct: true,
      },
      {
        ecosystem: 'npm',
        name: 'jest',
        version: '30.0.0',
        dev: true,
        direct: true,
      },
    ]);
    expect(result.warnings).toEqual([]);
    expect(result.findings).toEqual([
      expect.objectContaining({
        packageName: 'lodash',
        vulnId: 'GHSA-aaaa',
        severity: 'high',
        fixedVersion: '4.17.21',
        isDirect: true,
      }),
    ]);
  });

  it('ne renvoie ni finding ni avertissement quand aucune faille n’est connue', async () => {
    writeLock(lockfile);

    await expect(scanner.scan(dir)).resolves.toEqual({
      findings: [],
      warnings: [],
    });
  });

  it('avertit (sans appeler OSV) quand il n’y a pas de package-lock.json', async () => {
    const result = await scanner.scan(dir);

    expect(result.findings).toEqual([]);
    expect(result.warnings).toEqual([
      expect.stringContaining('aucun package-lock.json'),
    ]);
    expect(findVulnerabilities).not.toHaveBeenCalled();
  });

  it('avertit quand le lockfile est illisible', async () => {
    writeLock('{ pas du json');

    const result = await scanner.scan(dir);

    expect(result.warnings).toEqual([
      expect.stringContaining('JSON illisible'),
    ]);
    expect(findVulnerabilities).not.toHaveBeenCalled();
  });

  it('avertit quand le lockfile est d’un format non supporté (v1)', async () => {
    writeLock(JSON.stringify({ lockfileVersion: 1, dependencies: {} }));

    const result = await scanner.scan(dir);

    expect(result.warnings).toEqual([
      expect.stringContaining('lockfileVersion 2 ou 3'),
    ]);
  });

  it('laisse remonter une panne d’OSV (le scan doit échouer, pas afficher "tout va bien")', async () => {
    writeLock(lockfile);
    findVulnerabilities.mockRejectedValue(new OsvError('OSV injoignable'));

    await expect(scanner.scan(dir)).rejects.toBeInstanceOf(OsvError);
  });
});
