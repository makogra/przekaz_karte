/**
 * `admin:create <username> [password]` — insert an administrator.
 * The password is prompted for when not given on the command line, and is
 * stored as an argon2id hash (docs/architecture.md §6).
 *
 * Run with: pnpm --filter @cardgame/server admin:create ala
 */
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { admins } from '../db/schema';
import { createDb, createPool, databaseUrl } from '../db/db';
import { hashPassword } from '../auth/password';

async function promptPassword(): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const pw = await rl.question('Hasło administratora: ');
    return pw.trim();
  } finally {
    rl.close();
  }
}

export async function createAdmin(username: string, password?: string): Promise<{ id: string; username: string }> {
  const pw = password ?? (await promptPassword());
  if (pw.length < 8) throw new Error('Hasło musi mieć co najmniej 8 znaków.');
  const pool = createPool(databaseUrl());
  try {
    const db = createDb(pool);
    const [row] = await db.insert(admins).values({ username, passwordHash: await hashPassword(pw) }).returning();
    if (!row) throw new Error('Nie udało się utworzyć administratora.');
    return { id: row.id, username: row.username };
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const username = process.argv[2];
  const password = process.argv[3];
  if (!username) {
    console.error('Użycie: admin:create <username> [password]');
    process.exit(1);
  }
  createAdmin(username, password ?? undefined)
    .then((admin) => {
      console.log(`Utworzono administratora „${admin.username}”.`);
      process.exit(0);
    })
    .catch((err: Error) => {
      console.error(`Błąd: ${err.message}`);
      process.exit(1);
    });
}