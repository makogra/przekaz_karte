import { Global, Module } from '@nestjs/common';
import type { Pool } from 'pg';
import { createDb, createPool, databaseUrl, type Database } from './db';

export const DATABASE = 'DATABASE';
export const POOL = 'POOL';

@Global()
@Module({
  providers: [
    { provide: POOL, useFactory: (): Pool => createPool(databaseUrl()) },
    { provide: DATABASE, useFactory: (pool: Pool): Database => createDb(pool), inject: [POOL] },
  ],
  exports: [DATABASE, POOL],
})
export class DatabaseModule {}