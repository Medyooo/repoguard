import type { Dependency } from '../parse-lockfile';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export interface Vulnerability {
  id: string;
  aliases: string[];
  summary: string;
  severity: Severity;
  fixedVersions: string[];
  url: string;
}

export interface DependencyVulnerabilities {
  dependency: Dependency;
  vulnerabilities: Vulnerability[];
}
