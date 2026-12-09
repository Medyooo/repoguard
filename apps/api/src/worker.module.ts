import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { QueueModule } from './queue/queue.module';
import { ScanProcessor } from './scanner/scan.processor';
import { ScansRepository } from './scans/scans.repository';
import { AppConfigModule } from './config/app-config-module';

@Module({
  imports: [AppConfigModule, DatabaseModule, QueueModule],
  providers: [ScansRepository, ScanProcessor],
})
export class WorkerModule {}
