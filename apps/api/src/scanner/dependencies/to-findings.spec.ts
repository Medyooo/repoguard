import type { Dependency } from './parse-lockfile';
import type { DependencyVulnerabilities, Vulnerability } from './osv/osv.types';
import { toFindings } from './to-findings';

const dependency: Dependency = {
  ecosystem: 'npm',
  name: 'lodash',
  version: '4.17.20',
  dev: false,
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
  it('convertit une faille en finding', () => {
    expect(toFindings([entry([vulnerability()])])).toEqual([
      {
        kind: 'dependency',
        severity: 'high',
        title: 'lodash@4.17.20 : Command injection',
        file: 'package-lock.json',
        fix: 'Mettre à jour vers 4.17.21',
        url: 'https://osv.dev/vulnerability/GHSA-aaaa',
        dev: false,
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

  it('liste toutes les versions corrigées', () => {
    const [finding] = toFindings([
      entry([vulnerability({ fixedVersions: ['4.17.21', '5.0.1'] })]),
    ]);

    expect(finding?.fix).toBe('Mettre à jour vers 4.17.21 ou 5.0.1');
  });

  it('n’invente pas de correctif quand aucune version corrigée n’est connue', () => {
    const [finding] = toFindings([
      entry([vulnerability({ fixedVersions: [] })]),
    ]);

    expect(finding).not.toHaveProperty('fix');
  });

  it('utilise l’identifiant quand il n’y a pas de résumé', () => {
    const [finding] = toFindings([entry([vulnerability({ summary: '' })])]);

    expect(finding?.title).toBe('lodash@4.17.20 : GHSA-aaaa');
  });

  it('conserve la gravité inconnue telle quelle', () => {
    const [finding] = toFindings([
      entry([vulnerability({ severity: 'unknown' })]),
    ]);

    expect(finding?.severity).toBe('unknown');
  });

  it('transmet le drapeau dev', () => {
    const [finding] = toFindings([
      entry([vulnerability()], { ...dependency, dev: true }),
    ]);

    expect(finding?.dev).toBe(true);
  });

  it('renvoie une liste vide sans résultat', () => {
    expect(toFindings([])).toEqual([]);
  });
});
