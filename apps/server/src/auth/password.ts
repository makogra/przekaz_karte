/**
 * Password helpers (argon2id), used by the admin:create script and admin login.
 * docs/database.md: passwords stored as secure hashes; no registration/reset.
 */
import * as argon2 from 'argon2';

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}