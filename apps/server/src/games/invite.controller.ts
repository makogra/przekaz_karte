import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { GameService, type InviteInfo } from './game.service';
import { InMemoryRateLimiter } from '../rate/rate';
import { AuthService, ADMIN_COOKIE, parseCookies } from '../auth/auth.service';

const JOIN_LIMITER = new InMemoryRateLimiter(60_000, 20);

@Controller('api/invites')
export class InviteController {
  constructor(
    private readonly games: GameService,
    private readonly auth: AuthService,
  ) {}

  @Get(':code')
  async info(@Param('code') code: string): Promise<InviteInfo> {
    const info = await this.games.findInvite(code);
    if (!info) throw new HttpException('Nieznany kod zaproszenia.', HttpStatus.NOT_FOUND);
    return info;
  }

  @Post(':code/identities')
  async identities(@Param('code') code: string, @Body() body: { username: string }): Promise<{ avatars: string[] }> {
    const info = await this.games.findInvite(code);
    if (!info) throw new HttpException('Nieznany kod zaproszenia.', HttpStatus.NOT_FOUND);
    return { avatars: await this.games.seatsForUsername(body.username) };
  }

  @Post(':code/join')
  async join(
    @Param('code') code: string,
    @Body() body: { username: string; avatarKey: string; password?: string },
    @Headers('x-forwarded-for') forwarded?: string,
    @Headers('cookie') cookie?: string,
  ): Promise<{ gamePlayerId: string; gameId: string; sessionToken: string }> {
    const key = `join:${(forwarded?.split(',')[0] ?? '').trim() || 'local'}`;
    if (!JOIN_LIMITER.check(key).allowed) {
      throw new HttpException('Za dużo prób dołączenia.', HttpStatus.TOO_MANY_REQUESTS);
    }
    try {
      const isAdmin = (await this.auth.validate(parseCookies(cookie)[ADMIN_COOKIE])) !== null;
      return await this.games.join(code, body.username, body.avatarKey, body.password, isAdmin);
    } catch (e) {
      const msg = (e as Error).message;
      const status =
        msg === 'INVITE_UNKNOWN'
          ? HttpStatus.NOT_FOUND
          : msg === 'PASSWORD_REQUIRED' || msg === 'BAD_PASSWORD'
            ? HttpStatus.UNAUTHORIZED
            : HttpStatus.BAD_REQUEST;
      throw new HttpException(msg, status);
    }
  }
}