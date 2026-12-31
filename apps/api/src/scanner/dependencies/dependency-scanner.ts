import { Injectable } from '@nestjs/common';
import { OsvClient } from './osv/osv.client';
import { LockfileError, parsePackageLock } from './parse-lockfile';
import { readPackageLock } from './read-lockfile';
import { toFindings } from './to-findings';
import { DependencyFinding } from '../finding';

export interface DependencyScanResult {
  findings: DependencyFinding[];
  /** Ce qui n'a pas pu être analysé : à afficher, sinon "0 faille" serait trompeur */
  warnings: string[];
}

@Injectable()
export class DependencyScanner {
  constructor(private readonly osv: OsvClient) {}

  async scan(repoDir: string): Promise<DependencyScanResult> {
    let dependencies;
    try {
      const content = await readPackageLock(repoDir);
      if (content === null) {
        return {
          findings: [],
          warnings: [
            'Dépendances non analysées : aucun package-lock.json à la racine du dépôt',
          ],
        };
      }
      dependencies = parsePackageLock(content);
    } catch (error) {
      if (error instanceof LockfileError) {
        return {
          findings: [],
          warnings: [`Dépendances non analysées : ${error.message}`],
        };
      }
      throw error;
    }

    // Une panne d'OSV n'est pas un problème du dépôt : on laisse l'erreur remonter (le scan échoue)
    const results = await this.osv.findVulnerabilities(dependencies);
    return { findings: toFindings(results), warnings: [] };
  }
}
