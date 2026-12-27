import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService, ADMIN_COOKIE, parseCookies } from './auth.service';

export interface AdminRequest extends Request {
  adminId?: string;
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const cookies = parseCookies(req.headers.cookie);
    const adminId = await this.auth.validate(cookies[ADMIN_COOKIE]);
    if (!adminId) throw new UnauthorizedException('Brak sesji administratora.');
    req.adminId = adminId;
    return true;
  }
}