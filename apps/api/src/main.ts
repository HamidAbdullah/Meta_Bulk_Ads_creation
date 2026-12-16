import './preload-env';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import * as cookieParser from 'cookie-parser';
import { json, urlencoded, raw } from 'express';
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

  // Disable default body parsers so we can raise JSON limits.
  // Multipart creative uploads are handled by Multer disk streaming (not JSON).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  const jsonLimit = process.env.JSON_BODY_LIMIT ?? '32mb';
  app.use('/api/v1/billing/webhooks/polar', raw({ type: 'application/json' }));
  app.use(json({ limit: jsonLimit }));
  app.use(urlencoded({ extended: true, limit: jsonLimit }));

  const corsOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins,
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

  // Node's default requestTimeout is 300s — too short for multi-GB creative uploads.
  const server = app.getHttpServer();
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;

  console.log(`API running on http://localhost:${port}`);
  console.log(`Swagger: http://localhost:${port}/api/docs`);
}

bootstrap();
