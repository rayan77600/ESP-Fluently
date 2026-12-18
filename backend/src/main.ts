import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { seedLanguages } from './database/seeds/languages.seed';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app);
  await seedLanguages(app.get(DataSource));
  await app.listen(3000, '0.0.0.0');
}
void bootstrap();
