import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { DATABASE } from '../db/database.module';
import type { Database } from '../db/db';
import { and, eq, gt } from 'drizzle-orm';
import { adminSessions, admins } from '../db/schema';
import { verifyPassword } from './password';
import { generateToken, hashToken } from './tokens';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const ADMIN_COOKIE = 'card_admin';

export interface AdminSession {
  adminId: string;
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async login(username: string, password: string): Promise<AdminSession> {
    const [admin] = await this.db.select().from(admins).where(eq(admins.username, username));
    if (!admin || !(await verifyPassword(admin.passwordHash, password))) {
      throw new UnauthorizedException('Błędny login lub hasło.');
    }
    const token = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await this.db.insert(adminSessions).values({
      tokenHash: hashToken(token),
      adminId: admin.id,
      expiresAt,
    });
    return { adminId: admin.id, token, expiresAt };
  }

  async validate(token: string | null | undefined): Promise<string | null> {
    if (!token) return null;
    const [row] = await this.db
      .select({ adminId: adminSessions.adminId })
      .from(adminSessions)
      .where(and(eq(adminSessions.tokenHash, hashToken(token)), gt(adminSessions.expiresAt, new Date())));
    return row?.adminId ?? null;
  }

  async logout(token: string | null | undefined): Promise<void> {
    if (!token) return;
    await this.db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token)));
  }
}

export { ADMIN_COOKIE };

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const value = part.slice(eqIdx + 1).trim();
    if (key) out[key] = value;
  }
  return out;
}