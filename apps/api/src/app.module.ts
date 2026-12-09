import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AppZodValidationPipe } from './common/zod-validation.pipe';
import { ScansModule } from './scans/scans.module';
import { APP_PIPE } from '@nestjs/core';
import { AppConfigModule } from './config/app-config-module';

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    HealthModule,
    ScansModule,
  ],
  providers: [{provide: APP_PIPE , useClass: AppZodValidationPipe}],
})
export class AppModule {}
