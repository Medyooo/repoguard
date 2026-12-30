import type { Finding } from '../finding';
import type { DependencyVulnerabilities } from './osv/osv.types';

const LOCKFILE_NAME = 'package-lock.json';

export function toFindings(results: DependencyVulnerabilities[]): Finding[] {
  return results.flatMap(({ dependency, vulnerabilities }) =>
    vulnerabilities.map((vulnerability): Finding => {
      const label = vulnerability.summary || vulnerability.id;
      const fix =
        vulnerability.fixedVersions.length > 0
          ? `Mettre à jour vers ${vulnerability.fixedVersions.join(' ou ')}`
          : undefined;

      return {
        kind: 'dependency',
        severity: vulnerability.severity,
        title: `${dependency.name}@${dependency.version} : ${label}`,
        file: LOCKFILE_NAME,
        ...(fix ? { fix } : {}),
        url: vulnerability.url,
        dev: dependency.dev,
      };
    }),
  );
}
