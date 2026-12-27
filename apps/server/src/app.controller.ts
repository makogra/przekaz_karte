import { Controller, Get } from '@nestjs/common';
import { GAME_NAME, PROTOCOL_VERSION } from '@cardgame/shared';

export interface Health {
  ok: boolean;
  game: string;
  protocol: number;
}

@Controller('api')
export class AppController {
  @Get('health')
  health(): Health {
    return { ok: true, game: GAME_NAME, protocol: PROTOCOL_VERSION };
  }
}