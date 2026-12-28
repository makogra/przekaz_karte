/**
 * Reachability probe used by DB-backed integration tests.
 *
 * `describe`/`it` skip decisions are resolved while a test file is being
 * collected — BEFORE `beforeAll` callbacks run. So the probe must complete at
 * module load time (callers use `await probeDatabase(url)` at the top level),
 * or the DB-backed tests can never be enabled when a real Postgres is present.
 */
import { createPool } from '../db/db';

export async function probeDatabase(url: string): Promise<boolean> {
  const probe = createPool(url);
  probe.on('error', () => undefined);
  try {
    const client = await probe.connect();
    await client.query('SELECT 1');
    client.release();
    await probe.end();
    return true;
  } catch {
    await probe.end().catch(() => undefined);
    return false;
  }
}