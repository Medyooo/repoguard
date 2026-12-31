import type { DependencyScanner } from './dependencies/dependency-scanner';
import type { DependencyFinding } from './finding';
import type { RepoFetcher } from './repo-fetcher';
import { ScanPipeline } from './scan-pipeline';

const ref = { owner: 'octocat', repo: 'hello', commitSha: 'a'.repeat(40) };

const finding: DependencyFinding = {
  packageName: 'lodash',
  version: '4.17.20',
  vulnId: 'GHSA-aaaa',
  severity: 'high',
  summary: 'Command injection',
  fixedVersion: '4.17.21',
  isDirect: true,
  isDev: false,
};

describe('ScanPipeline', () => {
  let withRepository: jest.Mock;
  let scan: jest.Mock;
  let pipeline: ScanPipeline;

  beforeEach(() => {
    // Le faux fetcher exécute `work` avec un dossier fictif, comme le vrai le ferait
    withRepository = jest.fn(
      async (_ref, work: (dir: string) => Promise<unknown>) =>
        work('/tmp/repo'),
    );
    scan = jest.fn().mockResolvedValue({ findings: [], warnings: [] });
    pipeline = new ScanPipeline(
      { withRepository } as unknown as RepoFetcher,
      { scan } as unknown as DependencyScanner,
    );
  });

  it('télécharge le dépôt demandé puis analyse le dossier obtenu', async () => {
    await pipeline.run(ref);

    expect(withRepository).toHaveBeenCalledWith(ref, expect.any(Function));
    expect(scan).toHaveBeenCalledWith('/tmp/repo');
  });

  it('renvoie les findings et les avertissements du scanner', async () => {
    scan.mockResolvedValue({
      findings: [finding],
      warnings: ['Dépendances non analysées : ...'],
    });

    await expect(pipeline.run(ref)).resolves.toEqual({
      dependencyFindings: [finding],
      warnings: ['Dépendances non analysées : ...'],
    });
  });

  it('laisse remonter l’erreur d’un scanner (le fetcher nettoie le dossier dans tous les cas)', async () => {
    scan.mockRejectedValue(new Error('OSV injoignable'));

    await expect(pipeline.run(ref)).rejects.toThrow('OSV injoignable');
  });

  it('laisse remonter l’erreur du téléchargement sans lancer de scanner', async () => {
    withRepository.mockRejectedValue(new Error('téléchargement impossible'));

    await expect(pipeline.run(ref)).rejects.toThrow(
      'téléchargement impossible',
    );
    expect(scan).not.toHaveBeenCalled();
  });
});
