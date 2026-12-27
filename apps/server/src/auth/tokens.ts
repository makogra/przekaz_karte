import { createHash, randomBytes } from 'node:crypto';

/** Generate a random session token to hand to the client (never stored in plaintext). */
export function generateToken(): string {
  return randomBytes(32).toString('hex');
}

/** One-way hash used to store a token in the database. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}