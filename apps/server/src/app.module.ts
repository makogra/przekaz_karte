import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './db/database.module';
import { AuthModule } from './auth/auth.module';
import { GamesModule } from './games/games.module';

@Module({
  imports: [DatabaseModule, AuthModule, GamesModule],
  controllers: [AppController],
})
export class AppModule {}