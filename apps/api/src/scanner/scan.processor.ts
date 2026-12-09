import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  SCAN_QUEUE,
  scanJobSchema,
  type ScanJobData,
} from '../queue/queue.constants';
import { ScansRepository } from '../scans/scans.repository';

@Processor(SCAN_QUEUE)
export class ScanProcessor extends WorkerHost {
  private readonly logger = new Logger(ScanProcessor.name);

  constructor(private readonly scans: ScansRepository) {
    super();
  }

  async process(job: Job<ScanJobData>): Promise<void> {
    const parsed = scanJobSchema.safeParse(job.data);
    if (!parsed.success) {
      this.logger.error(`Job ${job.id} ignoré : données invalides`);
      return;
    }
    const { scanId } = parsed.data;

    if (!(await this.scans.claim(scanId))) {
      this.logger.warn(
        `Scan ${scanId} déjà pris en charge ou introuvable, job ignoré`,
      );
      return;
    }

    try {
      await this.run();
      await this.scans.markCompleted(scanId);
    } catch (error) {
      this.logger.error(
        `Scan ${scanId} en échec : ${(error as Error).message}`,
      );
      await this.scans.markFailed(scanId, 'Le scan a échoué');
      throw error;
    }
  }

  // M3 : téléchargement du dépôt, scan des dépendances et des secrets
  private async run(): Promise<void> {}
}
