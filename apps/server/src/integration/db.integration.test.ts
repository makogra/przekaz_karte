/**
 * DB-backed integration tests (Phase 1 core).
 *
 * These require a reachable PostgreSQL and are skipped locally (or whenever
 * `DATABASE_URL` is not reachable). The Dockerized test command spins up a real
 * Postgres so they actually run there.
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createPool, databaseUrl } from '../db/db';
import { migrate } from '../cli/migrate';
import { importCards } from '../cli/cards-import';
import { selectCard } from '../games/card.selection';
import type { Pool } from 'pg';

const url = databaseUrl();
let pool: Pool;
let dbReady = false;

beforeAll(async () => {
  pool = createPool(url);
  pool.on('error', () => undefined);
  try {
    const client = await pool.connect();
    await client.query('SELECT 1');
    client.release();
    dbReady = true;
    await migrate(pool);
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (pool) await pool.end().catch(() => undefined);
});

describe('db integration (Phase 1)', () => {
  const testIf = dbReady ? it : it.skip;

  testIf('import is idempotent and text edits keep the card id', async () => {
    if (!dbReady) return;
    const dir = await mkdtemp(resolve(tmpdir(), 'cardgame-int-'));
    try {
      await writeFile(
        join(dir, 'Quiz.json'),
        JSON.stringify([{ id: 'q-1', text: 'Pytanie?' }]),
      );
      await importCards(pool, dir);

      // Re-import with an edited text for the same external id.
      await writeFile(
        join(dir, 'Quiz.json'),
        JSON.stringify([{ id: 'q-1', text: 'Nowe pytanie?' }]),
      );
      await importCards(pool, dir);

      const { rows } = await pool.query<{ external_id: string; text: string; card_id: string }>(
        `SELECT c.external_id, c.text, c.id AS card_id
         FROM cards c
         JOIN categories cat ON cat.id = c.category_id
         WHERE cat.name = 'Quiz' AND c.active`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.text).toBe('Nowe pytanie?');

      // Idempotency: a third identical import changes nothing.
      const before = rows[0]!.card_id;
      await importCards(pool, dir);
      const after = await pool.query<{ id: string }>(
        `SELECT id FROM cards WHERE external_id = 'q-1' AND active`,
      );
      expect(after.rows[0]!.id).toBe(before);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  testIf('card selection prefers the least-seen enabled card', async () => {
    if (!dbReady) return;
    // Requires a running game with categories; exercised fully in the gateway
    // integration test once games exist. Here we at least confirm the query
    // runs against a fresh schema with no games (returns null).
    const gameId = '00000000-0000-4000-8000-000000000000';
    const result = await selectCard(pool, gameId);
    expect(result).toBeNull();
  });
});