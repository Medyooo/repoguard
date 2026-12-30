import { LockfileError, parsePackageLock } from './parse-lockfile';

const lock = (packages: Record<string, unknown>, lockfileVersion = 3): string =>
  JSON.stringify({ name: 'demo', lockfileVersion, packages });

describe('parsePackageLock', () => {
  it('extrait nom et version des paquets, sans la racine', () => {
    const result = parsePackageLock(
      lock({
        '': { name: 'demo', version: '1.0.0' },
        'node_modules/lodash': { version: '4.17.20' },
      }),
    );

    expect(result).toEqual([
      { ecosystem: 'npm', name: 'lodash', version: '4.17.20', dev: false },
    ]);
  });

  it('gère les paquets avec scope', () => {
    const result = parsePackageLock(
      lock({ 'node_modules/@nestjs/core': { version: '11.0.0' } }),
    );
    expect(result[0]?.name).toBe('@nestjs/core');
  });

  it('gère les dépendances imbriquées (garde le dernier node_modules)', () => {
    const result = parsePackageLock(
      lock({ 'node_modules/a/node_modules/@s/b': { version: '2.0.0' } }),
    );
    expect(result).toEqual([
      { ecosystem: 'npm', name: '@s/b', version: '2.0.0', dev: false },
    ]);
  });

  it('marque les dépendances de dev', () => {
    const result = parsePackageLock(
      lock({ 'node_modules/jest': { version: '30.0.0', dev: true } }),
    );
    expect(result[0]?.dev).toBe(true);
  });

  it('dédoublonne nom@version ; une seule utilisation en prod suffit à la rendre non-dev', () => {
    const result = parsePackageLock(
      lock({
        'node_modules/x': { version: '1.0.0', dev: true },
        'node_modules/a/node_modules/x': { version: '1.0.0' },
      }),
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.dev).toBe(false);
  });

  it('garde deux versions différentes du même paquet', () => {
    const result = parsePackageLock(
      lock({
        'node_modules/x': { version: '1.0.0' },
        'node_modules/a/node_modules/x': { version: '2.0.0' },
      }),
    );
    expect(result.map((d) => d.version).sort()).toEqual(['1.0.0', '2.0.0']);
  });

  it('ignore les liens (workspaces), les versions non semver et les entrées sans version', () => {
    const result = parsePackageLock(
      lock({
        'node_modules/ws': { link: true },
        'node_modules/gitdep': {
          version: 'git+https://github.com/a/b.git#abc',
        },
        'node_modules/latest': { version: 'latest' },
        'node_modules/nover': {},
        'packages/api': { version: '1.0.0' }, // hors node_modules
        'node_modules/ok': { version: '1.2.3-beta.1' },
      }),
    );

    expect(result.map((d) => d.name)).toEqual(['ok']);
  });

  it('refuse un JSON illisible', () => {
    expect(() => parsePackageLock('{ pas du json')).toThrow(LockfileError);
  });

  it('refuse une structure inattendue', () => {
    expect(() =>
      parsePackageLock(
        JSON.stringify({ packages: { 'node_modules/a': { version: 3 } } }),
      ),
    ).toThrow(LockfileError);
  });

  it('refuse un lockfile v1 (pas de "packages")', () => {
    const v1 = JSON.stringify({
      lockfileVersion: 1,
      dependencies: { a: { version: '1.0.0' } },
    });
    expect(() => parsePackageLock(v1)).toThrow(/lockfileVersion 2 ou 3/);
  });

  it('refuse un fichier trop volumineux', () => {
    const huge = ' '.repeat(21 * 1024 * 1024);
    expect(() => parsePackageLock(huge)).toThrow(LockfileError);
  });

  it('ne se laisse pas piéger par des clés dangereuses (__proto__)', () => {
    const evil =
      '{"lockfileVersion":3,"packages":{"__proto__":{"version":"1.0.0"},"node_modules/ok":{"version":"1.0.0"}}}';
    const result = parsePackageLock(evil);

    expect(result.map((d) => d.name)).toEqual(['ok']);
    expect(({} as Record<string, unknown>).version).toBeUndefined();
  });
});
