import { z } from 'zod';

export interface Dependency {
  ecosystem: 'npm';
  name: string;
  version: string;
  dev: boolean;
}

export class LockfileError extends Error {}

export const MAX_LOCKFILE_BYTES = 20 * 1024 * 1024;
const NODE_MODULES = 'node_modules/';
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;

const packageSchema = z.object({
  version: z.string().optional(),
  dev: z.boolean().optional(),
  link: z.boolean().optional(),
});

const lockfileSchema = z.object({
  lockfileVersion: z.number().optional(),
  packages: z.record(z.string(), packageSchema).optional(),
});

/** "node_modules/a/node_modules/@s/b" -> "@s/b" */
function nameFromPath(path: string): string | null {
  const index = path.lastIndexOf(NODE_MODULES);
  if (index === -1) return null;
  const name = path.slice(index + NODE_MODULES.length);
  return name === '' ? null : name;
}

export function parsePackageLock(content: string): Dependency[] {
  if (Buffer.byteLength(content) > MAX_LOCKFILE_BYTES) {
    throw new LockfileError('package-lock.json trop volumineux');
  }

  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new LockfileError('package-lock.json invalide (JSON illisible)');
  }

  const parsed = lockfileSchema.safeParse(json);
  if (!parsed.success)
    throw new LockfileError(
      'package-lock.json invalide (structure inattendue)',
    );

  const { packages } = parsed.data;
  if (!packages) {
    throw new LockfileError(
      'Format non supporté : lockfileVersion 2 ou 3 requis',
    );
  }

  const found = new Map<string, Dependency>();

  for (const [path, pkg] of Object.entries(packages)) {
    const name = nameFromPath(path); // "" (racine) et chemins hors node_modules -> null
    if (!name || pkg.link || !pkg.version || !SEMVER.test(pkg.version))
      continue;

    const key = `${name}@${pkg.version}`;
    const dev = pkg.dev === true;
    const existing = found.get(key);
    if (existing) {
      existing.dev = existing.dev && dev; // utilisée en prod quelque part -> pas "dev"
    } else {
      found.set(key, { ecosystem: 'npm', name, version: pkg.version, dev });
    }
  }

  return [...found.values()];
}
