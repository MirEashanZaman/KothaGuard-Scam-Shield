import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const httpLogger = new Logger('HTTP');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.on('finish', () => {
      if (req.originalUrl !== '/health') {
        httpLogger.log(`${req.method} ${req.originalUrl} -> ${res.statusCode}`);
      }
    });
    next();
  });

  const rawOrigins = process.env.DASHBOARD_ORIGIN?.trim();
  const origin = rawOrigins
    ? rawOrigins === '*'
      ? true
      : rawOrigins.split(',').map((item) => item.trim()).filter(Boolean)
    : ['http://localhost:3001'];

  app.enableCors({
    origin,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  app.useWebSocketAdapter(new WsAdapter(app));
  const port = Number(process.env.PORT) || 3000;
  await app.listen(port);
}

bootstrap();
