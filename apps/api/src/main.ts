import './preload-env';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import {
  assertProductionSecrets,
  assertSystemTokenNotAllowedInProduction,
} from './config/local.config';
import {
  assertPostgresDatabaseUrl,
  assertProductionDatabaseConfig,
} from './config/database.config';
import { PrismaService } from './prisma/prisma.service';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  assertSystemTokenNotAllowedInProduction();
  assertPostgresDatabaseUrl();
  assertProductionSecrets();
  assertProductionDatabaseConfig();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000'],
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.setGlobalPrefix('api/v1');

  const config = new DocumentBuilder()
    .setTitle('Meta Ads Bulk Upload API')
    .setDescription('Enterprise Meta Ads bulk creation platform')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 4000;

  const prisma = app.get(PrismaService);
  const dbStatus = await prisma.validateConnection();
  app.get(Logger).log(
    `Database ready (${dbStatus.engine}, ${dbStatus.migrationCount} migration(s))`,
  );

  await app.listen(port);
  console.log(`API running on http://localhost:${port}`);
  console.log(`Swagger: http://localhost:${port}/api/docs`);
}

bootstrap();
