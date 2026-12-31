import type { Severity } from './dependencies/osv/osv.types';

export interface DependencyFinding {
  packageName: string;
  version: string;
  vulnId: string;
  severity: Severity;
  summary: string;
  fixedVersion: string | null;
  isDirect: boolean;
  isDev: boolean;
}

export interface SecretFinding {
  ruleId: string;
  severity: Severity;
  filePath: string;
  line: number;
  redactedMatch: string;
  fingerprint: string;
}
