import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('stores an argon2id hash that verifies and rejects a wrong password', async () => {
    const hash = await hashPassword('tajne-haslo');
    expect(hash).not.toContain('tajne-haslo');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(hash, 'tajne-haslo')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'zle-haslo')).resolves.toBe(false);
  });
});