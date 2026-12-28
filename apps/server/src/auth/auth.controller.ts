import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Res,
  Headers,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthService, ADMIN_COOKIE } from './auth.service';
import { InMemoryRateLimiter } from '../rate/rate';

const LOGIN_LIMITER = new InMemoryRateLimiter(60_000, 10);

@Controller('api/admin')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: { username: string; password: string },
    @Res({ passthrough: true }) res: Response,
    @Headers('x-forwarded-for') forwarded?: string,
  ): Promise<{ ok: true }> {
    const key = `login:${(forwarded?.split(',')[0] ?? '').trim() || 'local'}`;
    if (!LOGIN_LIMITER.check(key).allowed) {
      throw new HttpException('Za dużo prób logowania.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const session = await this.auth.login(body.username, body.password);
    res.cookie(ADMIN_COOKIE, session.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env['NODE_ENV'] === 'production',
      expires: session.expiresAt,
      path: '/',
    });
    return { ok: true };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(
    @Res({ passthrough: true }) res: Response,
    @Headers('cookie') cookieHeader?: string,
  ): Promise<{ ok: true }> {
    const cookies = (cookieHeader ?? '').split(';').reduce<Record<string, string>>((acc, part) => {
      const [k, v] = part.split('=');
      if (k) acc[k.trim()] = (v ?? '').trim();
      return acc;
    }, {});
    await this.auth.logout(cookies[ADMIN_COOKIE]);
    res.clearCookie(ADMIN_COOKIE, { path: '/' });
    return { ok: true };
  }
}