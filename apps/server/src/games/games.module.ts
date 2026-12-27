import { Module } from '@nestjs/common';
import { GameService } from './game.service';
import { AdminGameController } from './game.controller';
import { InviteController } from './invite.controller';
import { GameGateway } from '../socket/game.gateway';
import { RoomBroadcaster } from '../rooms/room.broadcast';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [AdminGameController, InviteController],
  providers: [GameService, RoomBroadcaster, GameGateway],
  exports: [GameService, RoomBroadcaster],
})
export class GamesModule {}