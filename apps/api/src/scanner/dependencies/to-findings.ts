import type { DependencyVulnerabilities } from './osv/osv.types';
import { DependencyFinding } from '../finding';


export function toFindings(results: DependencyVulnerabilities[]): DependencyFinding[] {
  return results.flatMap(({ dependency, vulnerabilities }) =>
    vulnerabilities.map((vulnerability): DependencyFinding => {
      const label = vulnerability.summary || vulnerability.id;
      const fix =
        vulnerability.fixedVersions.length > 0
          ? `${vulnerability.fixedVersions.join(', ')}`
          : undefined;

      return {
        packageName: dependency.name,
        version: dependency.version,
        vulnId: vulnerability.id,
        severity: vulnerability.severity,
        summary: label,
        fixedVersion: fix ?? null,
        isDirect: dependency.direct,
        isDev: dependency.dev,
      };
    }),
  );
}
