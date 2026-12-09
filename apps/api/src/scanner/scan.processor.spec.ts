import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { ScanJobData } from '../queue/queue.constants';
import type { ScansRepository } from '../scans/scans.repository';
import { ScanProcessor } from './scan.processor';

const ID = '3f6c1d2e-8a4b-4c1e-9f0a-2b7d5e6f1a90';
const job = (data: unknown) =>
  ({ id: 'job-1', data }) as unknown as Job<ScanJobData>;

function setup(claimed = true) {
  const scans = {
    claim: jest.fn().mockResolvedValue(claimed),
    markCompleted: jest.fn().mockResolvedValue(undefined),
    markFailed: jest.fn().mockResolvedValue(undefined),
  };
  const processor = new ScanProcessor(scans as unknown as ScansRepository);
  return { processor, scans };
}

describe('ScanProcessor', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('prend le scan en charge puis le termine', async () => {
    const { processor, scans } = setup();

    await processor.process(job({ scanId: ID }));

    expect(scans.claim).toHaveBeenCalledWith(ID);
    expect(scans.markCompleted).toHaveBeenCalledWith(ID);
    expect(scans.claim.mock.invocationCallOrder[0]).toBeLessThan(
      scans.markCompleted.mock.invocationCallOrder[0],
    );
  });

  it('ignore un scan déjà pris en charge, sans erreur', async () => {
    const { processor, scans } = setup(false);

    await expect(
      processor.process(job({ scanId: ID })),
    ).resolves.toBeUndefined();
    expect(scans.markCompleted).not.toHaveBeenCalled();
    expect(scans.markFailed).not.toHaveBeenCalled();
  });

  it.each([undefined, null, {}, { scanId: 42 }, { scanId: 'pas-un-uuid' }])(
    'ignore des données de job invalides (%j) sans toucher à la base',
    async (data) => {
      const { processor, scans } = setup();

      await expect(processor.process(job(data))).resolves.toBeUndefined();
      expect(scans.claim).not.toHaveBeenCalled();
    },
  );

  it('marque le scan failed et relance l’erreur si la fin échoue', async () => {
    const { processor, scans } = setup();
    const boom = new Error('db down');
    scans.markCompleted.mockRejectedValue(boom);

    await expect(processor.process(job({ scanId: ID }))).rejects.toBe(boom);
    expect(scans.markFailed).toHaveBeenCalledWith(ID, 'Le scan a échoué');
  });

  it('n’écrit pas la cause technique en base', async () => {
    const { processor, scans } = setup();
    scans.markCompleted.mockRejectedValue(new Error('password=hunter2'));

    await processor.process(job({ scanId: ID })).catch(() => undefined);
    expect(JSON.stringify(scans.markFailed.mock.calls)).not.toContain(
      'hunter2',
    );
  });
});
