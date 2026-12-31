import type { Dependency } from './parse-lockfile';
import type { DependencyVulnerabilities, Vulnerability } from './osv/osv.types';
import { toFindings } from './to-findings';

const dependency: Dependency = {
  ecosystem: 'npm',
  name: 'lodash',
  version: '4.17.20',
  dev: false,
  direct: true,
};

const vulnerability = (
  overrides: Partial<Vulnerability> = {},
): Vulnerability => ({
  id: 'GHSA-aaaa',
  aliases: [],
  summary: 'Command injection',
  severity: 'high',
  fixedVersions: ['4.17.21'],
  url: 'https://osv.dev/vulnerability/GHSA-aaaa',
  ...overrides,
});

const entry = (
  vulnerabilities: Vulnerability[],
  dep: Dependency = dependency,
): DependencyVulnerabilities => ({ dependency: dep, vulnerabilities });

describe('toFindings', () => {
  it('convertit une faille en finding aligné sur la table dependency_findings', () => {
    expect(toFindings([entry([vulnerability()])])).toEqual([
      {
        packageName: 'lodash',
        version: '4.17.20',
        vulnId: 'GHSA-aaaa',
        severity: 'high',
        summary: 'Command injection',
        fixedVersion: '4.17.21',
        isDirect: true,
        isDev: false,
      },
    ]);
  });

  it('renvoie un finding par faille', () => {
    const result = toFindings([
      entry([vulnerability(), vulnerability({ id: 'GHSA-bbbb' })]),
      entry([vulnerability()], { ...dependency, name: 'other' }),
    ]);

    expect(result).toHaveLength(3);
  });

  it('joint toutes les versions corrigées avec une virgule', () => {
    const [finding] = toFindings([
      entry([vulnerability({ fixedVersions: ['4.17.21', '5.0.1'] })]),
    ]);

    expect(finding?.fixedVersion).toBe('4.17.21, 5.0.1');
  });

  it('met fixedVersion à null quand aucune version corrigée n’est connue', () => {
    const [finding] = toFindings([
      entry([vulnerability({ fixedVersions: [] })]),
    ]);

    expect(finding?.fixedVersion).toBeNull();
  });

  it('utilise l’identifiant comme résumé quand il n’y a pas de résumé', () => {
    const [finding] = toFindings([entry([vulnerability({ summary: '' })])]);

    expect(finding?.summary).toBe('GHSA-aaaa');
  });

  it('conserve la gravité inconnue telle quelle', () => {
    const [finding] = toFindings([
      entry([vulnerability({ severity: 'unknown' })]),
    ]);

    expect(finding?.severity).toBe('unknown');
  });

  it('transmet isDev et isDirect depuis la dépendance', () => {
    const [finding] = toFindings([
      entry([vulnerability()], { ...dependency, dev: true, direct: false }),
    ]);

    expect(finding?.isDev).toBe(true);
    expect(finding?.isDirect).toBe(false);
  });

  it('renvoie une liste vide sans résultat', () => {
    expect(toFindings([])).toEqual([]);
  });
});
