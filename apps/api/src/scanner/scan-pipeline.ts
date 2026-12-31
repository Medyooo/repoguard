import { Injectable } from '@nestjs/common';
import { DependencyScanner } from './dependencies/dependency-scanner';
import { RepoFetcher } from './repo-fetcher';
import { DependencyFinding } from './finding';

type RepoRef = Parameters<RepoFetcher['withRepository']>[0];

export interface ScanReport {
  dependencyFindings: DependencyFinding[];
  /** Ce qui n'a pas pu être analysé : à afficher pour ne pas laisser croire que tout est sain */
  warnings: string[];
}

@Injectable()
export class ScanPipeline {
  constructor(
    private readonly fetcher: RepoFetcher,
    private readonly dependencies: DependencyScanner,
  ) {}

  async run(ref: RepoRef): Promise<ScanReport> {
    // Le dossier du dépôt n'existe que pendant ce callback : il est supprimé ensuite, même en cas d'erreur
    return this.fetcher.withRepository(ref, async (dir) => {
      const dependencyResult = await this.dependencies.scan(dir);

      return {
        dependencyFindings: [...dependencyResult.findings],
        warnings: [...dependencyResult.warnings],
      };
    });
  }
}
