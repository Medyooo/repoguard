import type { Severity } from './dependencies/osv/osv.types';

export type FindingKind = 'dependency' | 'secret';

export interface Finding {
  kind: FindingKind;
  severity: Severity;
  title: string;
  file: string;
  line?: number;
  dev?: boolean;
  fix?: string;
  url?: string;
}
