import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  new Logger('Worker').log('Worker démarré, en attente de jobs');
}

bootstrap().catch((error) => {
  new Logger('Worker').error(
    `Démarrage impossible : ${(error as Error).message}`,
  );
  process.exit(1);
});
