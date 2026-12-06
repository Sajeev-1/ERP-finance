import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  const config = configureApp(app);
  await app.listen(config.port);
  app.get(Logger).log(`Finance ERP API listening on :${config.port}/${config.apiPrefix}`, 'Bootstrap');
}

await bootstrap();
