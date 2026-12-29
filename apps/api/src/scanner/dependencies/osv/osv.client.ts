import { Injectable } from '@nestjs/common';
import {
  batchResponseSchema,
  VulnDetail,
  vulnDetailSchema,
} from './osv.schemas';
import { Dependency } from '../parse-lockfile';
import { DependencyVulnerabilities } from './osv.types';
import { toVulnerability } from './osv.mapper';

export class OsvError extends Error {}

const OSV_BASE_URL = 'https://api.osv.dev';
const TIMEOUT_MS = 15_000;
const BATCH_SIZE = 1000; // limite imposée par OSV
const MAX_PAGES = 5; // garde-fou si OSV pagine les résultats d'un paquet
const DETAIL_CONCURRENCY = 10;
const MAX_DEPENDENCIES = 5000;


interface PendingQuery {
  index: number; // position de la dépendance
  pageToken?: string;
}

@Injectable()
export class OsvClient {

  async findVulnerabilities(
    dependencies: Dependency[],
  ): Promise<DependencyVulnerabilities[]> {
    if (dependencies.length === 0) return [];
    if (dependencies.length > MAX_DEPENDENCIES) {
      throw new OsvError(
        `Trop de dépendances à analyser (max ${MAX_DEPENDENCIES})`,
      );
    }

    // Étape 1 : une requête groupée -> pour chaque dépendance, les ids de failles
    const idsByDependency = await this.queryIds(dependencies);

    // Étape 2 : le détail de chaque faille DISTINCTE, une seule fois
    const details = await this.fetchDetails([
      ...new Set(idsByDependency.flat()),
    ]);

    const results: DependencyVulnerabilities[] = [];
    dependencies.forEach((dependency, index) => {
      const vulnerabilities = [...new Set(idsByDependency[index])].flatMap(
        (id) => {
          const detail = details.get(id);
          return detail ? [toVulnerability(id, detail, dependency.name)] : [];
        },
      );
      if (vulnerabilities.length > 0)
        results.push({ dependency, vulnerabilities });
    });
    return results;
  }

  private async queryIds(dependencies: Dependency[]): Promise<string[][]> {
    const ids: string[][] = dependencies.map(() => []);
    let pending: PendingQuery[] = dependencies.map((_, index) => ({ index }));

    for (let page = 0; page < MAX_PAGES && pending.length > 0; page += 1) {
      const next: PendingQuery[] = [];

      for (let start = 0; start < pending.length; start += BATCH_SIZE) {
        const chunk = pending.slice(start, start + BATCH_SIZE);
        const body = {
          queries: chunk.map(({ index, pageToken }) => {
            const dependency = dependencies[index] as Dependency;
            return {
              package: {
                name: dependency.name,
                ecosystem: dependency.ecosystem,
              },
              version: dependency.version,
              ...(pageToken ? { page_token: pageToken } : {}),
            };
          }),
        };

        const parsed = batchResponseSchema.safeParse(
          await this.post('/v1/querybatch', body),
        );
        if (!parsed.success || parsed.data.results.length !== chunk.length) {
          throw new OsvError('Réponse OSV inattendue (querybatch)');
        }

        parsed.data.results.forEach((result, position) => {
          const { index } = chunk[position] as PendingQuery;
          ids[index]?.push(...(result.vulns ?? []).map((vuln) => vuln.id));
          if (result.next_page_token)
            next.push({ index, pageToken: result.next_page_token });
        });
      }
      pending = next;
    }

    if (pending.length > 0)
      throw new OsvError('Résultats OSV incomplets (trop de pages)');
    return ids;
  }

  private async fetchDetails(ids: string[]): Promise<Map<string, VulnDetail>> {
    const details = new Map<string, VulnDetail>();
    for (let start = 0; start < ids.length; start += DETAIL_CONCURRENCY) {
      const group = ids.slice(start, start + DETAIL_CONCURRENCY);
      const responses = await Promise.all(
        group.map((id) => this.get(`/v1/vulns/${encodeURIComponent(id)}`)),
      );
      responses.forEach((raw, position) => {
        const parsed = vulnDetailSchema.safeParse(raw);
        if (!parsed.success)
          throw new OsvError(`Réponse OSV inattendue (${group[position]})`);
        details.set(group[position] as string, parsed.data);
      });
    }
    return details;
  }

  private get(path: string): Promise<unknown> {
    return this.send(path, { method: 'GET' });
  }

  private post(path: string, body: unknown): Promise<unknown> {
    return this.send(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  private async send(path: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${OSV_BASE_URL}${path}`, {
        ...init,
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: 'application/json', ...init.headers },
      });
    } catch (error) {
      const timedOut =
        (error as { name?: string } | null)?.name === 'TimeoutError';
      throw new OsvError(
        timedOut ? 'OSV ne répond pas (timeout)' : 'OSV injoignable',
      );
    }

    if (!response.ok) throw new OsvError(`OSV a répondu ${response.status}`);

    try {
      return await response.json();
    } catch {
      throw new OsvError('Réponse OSV illisible');
    }
  }
}
