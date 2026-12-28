import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { GameService } from './games/game.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Serve the built web client (apps/web/dist) when present. This resolves from
  // the compiled file's own directory so it works regardless of the working
  // directory the server is launched from.
  const webDist = resolve(__dirname, '..', '..', 'web', 'dist');
  app.useStaticAssets(webDist, {
    maxAge: '1y',
    // Only /assets/* have hashed names; the rest must be revalidated or phones
    // keep the old version after a redeploy.
    setHeaders: (res, path) => {
      if (!path.includes('/assets/')) res.setHeader('cache-control', 'no-cache');
    },
  });

  app.enableCors();

  // After a restart no timers survive; running games come back paused (architecture §5).
  await app.get(GameService).recoverAfterRestart();

  await app.listen(process.env['PORT'] ?? 3000, '0.0.0.0');
}

void bootstrap();