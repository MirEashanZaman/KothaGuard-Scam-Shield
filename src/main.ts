import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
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
