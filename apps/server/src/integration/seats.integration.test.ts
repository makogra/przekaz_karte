/**
 * Joining, invites, queue reordering and restart recovery against a real
 * PostgreSQL. Skips when none is reachable.
 */
import 'reflect-metadata';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { createDb, createPool, databaseUrl } from '../db/db';
import { migrate } from '../cli/migrate';
import { hashPassword } from '../auth/password';
import { GameService } from '../games/game.service';
import { RoomBroadcaster } from '../rooms/room.broadcast';
import { probeDatabase } from './probe';

const url = databaseUrl();
const describeIf = (await probeDatabase(url)) ? describe : describe.skip;

describeIf('seats, invites and recovery', () => {
  const pool = createPool(url);
  const service = new GameService(createDb(pool), pool, new RoomBroadcaster());
  let gameId = '';
  let adminSeat = '';
  let code = '';

  beforeAll(async () => {
    await migrate(pool);
    await pool.query('TRUNCATE games, admins, players, categories, cards RESTART IDENTITY CASCADE');
    const admin = await pool.query<{ id: string }>(
      `INSERT INTO admins (username, password_hash) VALUES ('admin', $1) RETURNING id`,
      [await hashPassword('admin-haslo')],
    );
    const cat = await pool.query<{ id: string }>(`INSERT INTO categories (name) VALUES ('Quiz') RETURNING id`);
    await pool.query(`INSERT INTO cards (external_id, category_id, text) VALUES ('q-1', $1, 'Pytanie?')`, [cat.rows[0]!.id]);
    const created = await service.adminCreateGame({
      adminId: admin.rows[0]!.id,
      adminName: 'Admin',
      adminAvatar: 'a',
      name: 'Partia',
      password: 'tajne',
      categoryIds: [cat.rows[0]!.id],
      skipThreshold: 1,
    });
    ({ gameId, code } = created);
    adminSeat = created.adminSeatId;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('checks the game password', async () => {
    await expect(service.join(code, 'Basia', 'b', 'zle')).rejects.toThrow('BAD_PASSWORD');
  });

  it('gives a returning player the same seat', async () => {
    const first = await service.join(code, 'Basia', 'b', 'tajne');
    const again = await service.join(code, 'basia', 'b', 'tajne');
    expect(again.gamePlayerId).toBe(first.gamePlayerId);
  });

  it('only lets an authenticated admin reclaim the admin seat', async () => {
    await expect(service.join(code, 'Admin', 'a', 'tajne')).rejects.toThrow('ADMIN_SEAT');
    expect((await service.join(code, 'Admin', 'a', 'tajne', true)).gamePlayerId).toBe(adminSeat);
  });

  it('swaps two seats in the queue', async () => {
    const before = (await service.getRoomState(gameId))!.players.map((p) => p.id);
    const swapped = [before[1]!, before[0]!];
    expect(await service.reorderQueue(gameId, adminSeat, swapped)).toEqual({ ok: true });
    expect((await service.getRoomState(gameId))!.players.map((p) => p.id)).toEqual(swapped);
  });

  it('comes back paused after a restart and can be resumed', async () => {
    await service.handleCommand(gameId, { type: 'start', actor: adminSeat });
    await service.recoverAfterRestart();
    expect((await service.getRoomState(gameId))!.status).toBe('paused');
    await service.setConnected(gameId, adminSeat, true);
    await service.handleCommand(gameId, { type: 'resume', actor: adminSeat });
    const state = (await service.getRoomState(gameId))!;
    expect(state.status).toBe('running');
    expect(state.card).toBeTruthy();
  });

  it('survives everyone disconnecting past the grace period', async () => {
    for (const p of (await service.getRoomState(gameId))!.players) {
      await service.setConnected(gameId, p.id, false);
    }
    await new Promise((r) => setTimeout(r, 10_500));
    expect((await service.getRoomState(gameId))!.status).toBe('paused');
  }, 20_000);

  it('rejects an expired invite', async () => {
    await pool.query(`UPDATE invites SET expires_at = now() - interval '1 second'`);
    expect(await service.findInvite(code)).toBeNull();
  });
});
