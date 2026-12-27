/**
 * Tiny hand-rolled SQL migration runner (no extra tooling): applies *.sql files
 * from `migrations/` in lexical order, recording each in `schema_migrations`.
 *
 * Run with: pnpm --filter @cardgame/server db:migrate
 */
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPool, databaseUrl } from '../db/db';

const MIGRATIONS_DIR = resolve(__dirname, '..', '..', 'migrations');

export async function migrate(
  pool = createPool(databaseUrl()),
  dir: string = MIGRATIONS_DIR,
): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const existing = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
      if (existing.rowCount) continue;
      const sql = await readFile(resolve(dir, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        try {
          await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        } catch (err) {
          const code = (err as { code?: string }).code;
          // 23505 = unique_violation: another worker applied this migration in a
          // race (test files may migrate concurrently). Treat as already done.
          if (code !== '23505') throw err;
        }
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Błąd przy migracji ${file}: ${(err as Error).message}`);
      }
    }
    return applied;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  migrate()
    .then((files) => {
      if (files.length === 0) {
        console.log('Brak nowych migracji.');
      } else {
        console.log(`Zastosowano migracje: ${files.join(', ')}`);
      }
      process.exit(0);
    })
    .catch((err: Error) => {
      console.error(err.message);
      process.exit(1);
    });
}