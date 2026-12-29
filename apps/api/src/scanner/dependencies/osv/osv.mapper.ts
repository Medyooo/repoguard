import type { Severity, Vulnerability } from './osv.types';
import type { VulnDetail } from './osv.schemas';

export function toSeverity(databaseSpecific: unknown): Severity {
  if (typeof databaseSpecific !== 'object' || databaseSpecific === null)
    return 'unknown';
  const raw = (databaseSpecific as { severity?: unknown }).severity;
  if (typeof raw !== 'string') return 'unknown';
  switch (raw.toUpperCase()) {
    case 'CRITICAL':
      return 'critical';
    case 'HIGH':
      return 'high';
    case 'MODERATE':
    case 'MEDIUM':
      return 'medium';
    case 'LOW':
      return 'low';
    default:
      return 'unknown';
  }
}

/** Versions corrigées du paquet demandé uniquement (une faille peut toucher plusieurs paquets). */
export function fixedVersionsFor(
  detail: VulnDetail,
  packageName: string,
): string[] {
  const fixed = new Set<string>();
  for (const affected of detail.affected ?? []) {
    if (
      affected.package?.ecosystem !== 'npm' ||
      affected.package.name !== packageName
    )
      continue;
    for (const range of affected.ranges ?? []) {
      for (const event of range.events ?? []) {
        if (event.fixed) fixed.add(event.fixed);
      }
    }
  }
  return [...fixed];
}

export function toVulnerability(
  id: string,
  detail: VulnDetail,
  packageName: string,
): Vulnerability {
  return {
    id,
    aliases: detail.aliases ?? [],
    summary: detail.summary ?? '',
    severity: toSeverity(detail.database_specific),
    fixedVersions: fixedVersionsFor(detail, packageName),
    url: `https://osv.dev/vulnerability/${id}`,
  };
}
