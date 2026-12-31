import type { Dependency } from '../parse-lockfile';
import { OsvClient, OsvError } from './osv.client';

const dep = (name: string, version: string): Dependency => ({
  ecosystem: 'npm',
  name,
  version,
  dev: false,
  direct: false,
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

describe('OsvClient', () => {
  const client = new OsvClient();
  let fetchMock: jest.SpyInstance;

  const mockFetch = (handler: Handler): void => {
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) =>
        handler(String(input), init ?? {}),
      );
  };

  const batchBodies = (): {
    queries: {
      package: { name: string };
      version: string;
      page_token?: string;
    }[];
  }[] =>
    fetchMock.mock.calls
      .filter(([url]) => String(url).endsWith('/v1/querybatch'))
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)));

  const detailCalls = (): string[] =>
    fetchMock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes('/v1/vulns/'));

  afterEach(() => jest.restoreAllMocks());

  it('renvoie les failles avec gravité, résumé et version corrigée', async () => {
    mockFetch((url) => {
      if (url.endsWith('/v1/querybatch')) {
        return json({
          results: [{ vulns: [{ id: 'GHSA-aaaa-bbbb-cccc' }] }, {}],
        });
      }
      return json({
        id: 'GHSA-aaaa-bbbb-cccc',
        aliases: ['CVE-2021-23337'],
        summary: 'Command injection in lodash',
        database_specific: { severity: 'HIGH' },
        affected: [
          {
            package: { name: 'lodash', ecosystem: 'npm' },
            ranges: [{ events: [{ introduced: '0' }, { fixed: '4.17.21' }] }],
          },
          {
            package: { name: 'autre', ecosystem: 'npm' },
            ranges: [{ events: [{ fixed: '9.9.9' }] }],
          },
        ],
      });
    });

    const result = await client.findVulnerabilities([
      dep('lodash', '4.17.20'),
      dep('safe', '1.0.0'),
    ]);

    expect(result).toEqual([
      {
        dependency: dep('lodash', '4.17.20'),
        vulnerabilities: [
          {
            id: 'GHSA-aaaa-bbbb-cccc',
            aliases: ['CVE-2021-23337'],
            summary: 'Command injection in lodash',
            severity: 'high',
            fixedVersions: ['4.17.21'], // celle de "autre" est écartée
            url: 'https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc',
          },
        ],
      },
    ]);
  });

  it('envoie le bon corps à querybatch', async () => {
    mockFetch(() => json({ results: [{}] }));

    await client.findVulnerabilities([dep('@nestjs/core', '11.0.0')]);

    expect(batchBodies()[0]).toEqual({
      queries: [
        {
          package: { name: '@nestjs/core', ecosystem: 'npm' },
          version: '11.0.0',
        },
      ],
    });
  });

  it('ne fait rien sans dépendances', async () => {
    mockFetch(() => json({}));
    await expect(client.findVulnerabilities([])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('ne demande pas de détail quand il n’y a aucune faille', async () => {
    mockFetch(() => json({ results: [{}, {}] }));

    await expect(
      client.findVulnerabilities([dep('a', '1.0.0'), dep('b', '1.0.0')]),
    ).resolves.toEqual([]);
    expect(detailCalls()).toHaveLength(0);
  });

  it('demande une seule fois le détail d’une faille partagée par plusieurs paquets', async () => {
    mockFetch((url) =>
      url.endsWith('/v1/querybatch')
        ? json({
            results: [
              { vulns: [{ id: 'GHSA-same' }] },
              { vulns: [{ id: 'GHSA-same' }] },
            ],
          })
        : json({ id: 'GHSA-same', summary: 's' }),
    );

    const result = await client.findVulnerabilities([
      dep('a', '1.0.0'),
      dep('b', '1.0.0'),
    ]);

    expect(detailCalls()).toHaveLength(1);
    expect(result).toHaveLength(2);
    expect(result[0]?.vulnerabilities[0]?.severity).toBe('unknown');
  });

  it('découpe en lots de 1000 requêtes', async () => {
    mockFetch((_url, init) => {
      const { queries } = JSON.parse(String(init.body));
      return json({ results: queries.map(() => ({})) });
    });
    const deps = Array.from({ length: 2500 }, (_, i) => dep(`p${i}`, '1.0.0'));

    await client.findVulnerabilities(deps);

    expect(batchBodies().map((b) => b.queries.length)).toEqual([
      1000, 1000, 500,
    ]);
  });

  it('suit la pagination (next_page_token)', async () => {
    let call = 0;
    mockFetch((url) => {
      if (!url.endsWith('/v1/querybatch')) return json({ id: 'GHSA-p2' });
      call += 1;
      return call === 1
        ? json({
            results: [{ vulns: [{ id: 'GHSA-p1' }], next_page_token: 'tok' }],
          })
        : json({ results: [{ vulns: [{ id: 'GHSA-p2' }] }] });
    });

    const result = await client.findVulnerabilities([dep('a', '1.0.0')]);

    expect(batchBodies()[1]?.queries[0]?.page_token).toBe('tok');
    expect(result[0]?.vulnerabilities.map((v) => v.id).sort()).toEqual([
      'GHSA-p1',
      'GHSA-p2',
    ]);
  });

  it('appelle uniquement api.osv.dev, sans redirection ni Authorization', async () => {
    mockFetch(() => json({ results: [{}] }));

    await client.findVulnerabilities([dep('a', '1.0.0')]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).host).toBe('api.osv.dev');
    expect(init.redirect).toBe('manual');
    expect(JSON.stringify(init.headers)).not.toMatch(/authorization/i);
  });

  it('transforme un statut HTTP d’erreur en OsvError', async () => {
    mockFetch(() => json({}, 500));
    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toThrow('OSV a répondu 500');
  });

  it('refuse une redirection', async () => {
    mockFetch(
      () =>
        new Response(null, {
          status: 302,
          headers: { Location: 'https://evil.com' },
        }),
    );
    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toBeInstanceOf(OsvError);
  });

  it('signale un timeout', async () => {
    mockFetch(() =>
      Promise.reject(new DOMException('timeout', 'TimeoutError')),
    );
    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toThrow('timeout');
  });

  it('signale OSV injoignable', async () => {
    mockFetch(() => Promise.reject(new TypeError('fetch failed')));
    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toThrow('injoignable');
  });

  it('refuse une réponse de forme inattendue', async () => {
    mockFetch(() => json({ results: 'oops' }));
    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toBeInstanceOf(OsvError);
  });

  it('refuse un nombre de résultats différent du nombre de requêtes', async () => {
    mockFetch(() => json({ results: [{}, {}] }));
    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toBeInstanceOf(OsvError);
  });

  it('refuse un identifiant de faille piégé (injection de chemin)', async () => {
    mockFetch(() =>
      json({ results: [{ vulns: [{ id: '../../etc/passwd' }] }] }),
    );

    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toBeInstanceOf(OsvError);
    expect(detailCalls()).toHaveLength(0);
  });

  it('refuse trop de dépendances', async () => {
    mockFetch(() => json({}));
    const deps = Array.from({ length: 5001 }, (_, i) => dep(`p${i}`, '1.0.0'));

    await expect(client.findVulnerabilities(deps)).rejects.toThrow(
      'Trop de dépendances',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('échoue plutôt que de renvoyer un résultat incomplet si la pagination ne finit pas', async () => {
    mockFetch((url) =>
      url.endsWith('/v1/querybatch')
        ? json({
            results: [{ vulns: [{ id: 'GHSA-p1' }], next_page_token: 'tok' }],
          })
        : json({ id: 'GHSA-p1' }),
    );

    await expect(
      client.findVulnerabilities([dep('a', '1.0.0')]),
    ).rejects.toThrow('incomplets');
  });
});
