import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

/** Default local Postgres from compose.yaml (phase 0). Override with DATABASE_URL. */
export const DEFAULT_DATABASE_URL = 'postgres://cardgame:cardgame@localhost:5432/cardgame';

export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env['DATABASE_URL'] ?? DEFAULT_DATABASE_URL;
}

export function createPool(url: string = databaseUrl()): Pool {
  return new Pool({ connectionString: url });
}

export function createDb(pool: Pool): NodePgDatabase<typeof schema> {
  return drizzle(pool, { schema });
}

export type Database = NodePgDatabase<typeof schema>;