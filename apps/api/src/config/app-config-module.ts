import { ConfigModule } from '@nestjs/config';
import { envSchema } from './env.config';

export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  validate: (env) => envSchema.parse(env),
});
