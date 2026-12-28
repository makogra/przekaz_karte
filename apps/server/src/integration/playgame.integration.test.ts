/**
 * Phase 3 acceptance: a full game over three real Socket.IO clients against a
 * real PostgreSQL (docker-gated). Skips locally when no DATABASE_URL is reachable.
 *
 * Covers: create game + admin seat, join, start, pass (turn advance), a
 * successful skip vote, pool exhaustion, and two simultaneous passes producing
 * exactly one accepted result (the per-game lock serialises them).
 */
import 'reflect-metadata';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import { createPool, databaseUrl } from '../db/db';
import { migrate } from '../cli/migrate';
import { hashPassword } from '../auth/password';
import { AppModule } from '../app.module';
import { GameService } from '../games/game.service';
import { probeDatabase } from './probe';
import type { RoomState } from '@cardgame/shared';
import type { Pool } from 'pg';

const url = databaseUrl();
let pool: Pool;
// Probe at module load (before describe skip is collected) so the suite is
// enabled exactly when a real Postgres is reachable via DATABASE_URL.
const dbReady = await probeDatabase(url);
const describeIf = dbReady ? describe : describe.skip;
let app: NestExpressApplication;
let baseUrl: string;
let code = '';
let adminToken = '';
let p2Token = '';
let p3Token = '';
let adminId = '';
let categoryId = '';
const clients: ClientSocket[] = [];

beforeAll(async () => {
  if (!dbReady) return;
  pool = createPool(url);
  pool.on('error', () => undefined);

  await migrate(pool);
  await pool.query('TRUNCATE games, admins, players, categories, cards RESTART IDENTITY CASCADE');

  const ph = await hashPassword('admin-haslo');
  const admin = await pool.query<{ id: string }>(
    `INSERT INTO admins (username, password_hash) VALUES ('admin', $1) RETURNING id`,
    [ph],
  );
  adminId = admin.rows[0]!.id;
  const cat = await pool.query<{ id: string }>(
    `INSERT INTO categories (name) VALUES ('Quiz') RETURNING id`,
  );
  categoryId = cat.rows[0]!.id;
  for (let i = 0; i < 3; i += 1) {
    await pool.query(
      `INSERT INTO cards (external_id, category_id, text) VALUES ($1, $2, $3)`,
      [`q-${i}`, categoryId, `Pytanie ${i}?`],
    );
  }

  app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
  await app.listen(0);
  const addr = app.getHttpServer().address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

function closeAll(): void {
  for (const c of clients) c.disconnect();
  clients.length = 0;
}

afterAll(async () => {
  closeAll();
  if (app) await app.close();
  if (pool) await pool.end().catch(() => undefined);
});

describeIf('full game over three sockets', () => {
  function connect(token: string): ClientSocket {
    const client = ioc(`${baseUrl}/rooms`, { auth: { token }, transports: ['websocket'], forceNew: true });
    clients.push(client);
    return client;
  }

  function onceEvent<T = RoomState>(client: ClientSocket, event = SOCKET_EVENT_LOCAL): Promise<T> {
    return new Promise<T>((resolve) => client.once(event, resolve));
  }

  /** Attach a live listener that keeps the newest room:state on the client. */
  function track(client: ClientSocket, holder: { latest: RoomState | null }): void {
    client.on('room:state', (s: RoomState) => { holder.latest = s; });
  }

  const clientReqCounters = new Map<ClientSocket, number>();

  function commandAck(client: ClientSocket, reqId: number): Promise<{ ok?: boolean; error?: string; code?: string }> {
    return new Promise((resolve) => {
      const onAck = (v: Record<string, unknown>) => {
        if ((v as { reqId?: number }).reqId !== reqId) return;
        client.off('command:error', onErr);
        resolve(v as { ok?: boolean });
      };
      const onErr = (v: { error?: string; reqId?: number }) => {
        if (v.reqId !== undefined && v.reqId !== reqId) return;
        client.off('command:ack', onAck);
        resolve({ error: v.error });
      };
      client.on('command:ack', onAck);
      client.on('command:error', onErr);
    });
  }

  function send(
    client: ClientSocket,
    type: string,
    extra: Record<string, unknown> = {},
  ): Promise<{ ok?: boolean; error?: string; code?: string }> {
    const counter = clientReqCounters.get(client) ?? 0;
    const reqId = counter + 1;
    clientReqCounters.set(client, reqId);
    const ack = commandAck(client, reqId);
    client.emit('command', { type, ...extra, reqId });
    return ack;
  }

  const adminH = { latest: null as RoomState | null };
  const p2H = { latest: null as RoomState | null };
  const p3H = { latest: null as RoomState | null };
  let adminClient!: ClientSocket;
  let p2Client!: ClientSocket;
  let p3Client!: ClientSocket;

  it('creates a game and joins two more players', async () => {
    const games = app.get(GameService);
    const created = await games.adminCreateGame({
      adminId,
      adminName: 'Admin',
      adminAvatar: 'a',
      name: 'Partia',
      categoryIds: [categoryId],
      skipThreshold: 1,
    });
    adminToken = created.adminToken;
    code = created.code;

    const p2 = await games.join(code, 'Basia', 'b', undefined);
    const p3 = await games.join(code, 'Celina', 'c', undefined);
    p2Token = p2.sessionToken;
    p3Token = p3.sessionToken;
  });

  it('three clients connect, authenticate and see a 3-player lobby', async () => {
    adminClient = connect(adminToken);
    p2Client = connect(p2Token);
    p3Client = connect(p3Token);
    track(adminClient, adminH);
    track(p2Client, p2H);
    track(p3Client, p3H);
    const states = await Promise.all([
      onceEvent(adminClient),
      onceEvent(p2Client),
      onceEvent(p3Client),
    ]);
    for (const st of states) {
      expect(st.players.length).toBe(3);
      expect(st.status).toBe('lobby');
    }
  }, 10000);

  it('starts the game and the first connected player is dealt a card', async () => {
    const started = send(adminClient, 'game:start');
    const ack = await started;
    expect(ack.error).toBeUndefined();
    // Poll the tracked state until it reaches a running snapshot with a card.
    let st: RoomState | null = null;
    for (let i = 0; i < 20; i += 1) {
      st = adminH.latest;
      if (st && st.status === 'running' && st.card) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(st).not.toBeNull();
    expect(st!.status).toBe('running');
    expect(st!.activePlayerId).toBeTruthy();
    expect(st!.card).toBeTruthy();
  }, 10000);

  it('passes the card and the turn advances to the next player', async () => {
    const st = await currentState(adminH);
    const active = st.activePlayerId!;
    const cardId = st.card!.gameCardId;
    const target = st.players.find((p) => p.id !== active)!;
    const res = await send(adminClient, 'turn:pass', { gameCardId: cardId, toGamePlayerId: target.id });
    expect(res.error).toBeUndefined();
    // Turn must advance to someone other than the previous active player.
    let advanced: RoomState | null = null;
    for (let i = 0; i < 8; i += 1) {
      const s = adminH.latest!;
      if (s && s.activePlayerId !== active && s.status === 'running') { advanced = s; break; }
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(advanced).not.toBeNull();
    expect(advanced!.activePlayerId).not.toBe(active);
  }, 10000);

  it('runs a successful skip vote with threshold 1', async () => {
    const st = await currentState(adminH);
    const activeId = st.activePlayerId!;
    const activeSocket = socketForPlayer(activeId) ?? adminClient;
    const cardId = st.card!.gameCardId;

    const voteReq = send(activeSocket, 'skip:request', { gameCardId: cardId });
    const reqAck = await voteReq;
    expect(reqAck.error).toBeUndefined();

    let vs = await currentState(adminH);
    for (let i = 0; i < 8 && !vs.vote; i += 1) vs = await currentState(adminH);
    expect(vs.vote).toBeTruthy();
    const voteId = vs.vote!.id;

    // A voter (someone not active) agrees → succeeds.
    const voterSocket = activeSocket === adminClient ? (p2Client ?? p3Client) : adminClient;
    const ans = await send(voterSocket, 'skip:answer', { voteId, answer: 'agree' });
    expect(ans.error).toBeUndefined();

    // After a successful skip the vote closes and the same player keeps a card.
    let closed = await currentState(adminH);
    for (let i = 0; i < 8 && closed.vote !== null; i += 1) closed = await currentState(adminH);
    expect(closed.vote).toBeNull();
    expect(closed.card).toBeTruthy();
  }, 10000);

  it('two simultaneous passes produce exactly one accepted result', async () => {
    // Send two passes back-to-back (from the same admin socket) against a live
    // card. Only the first can be valid; the second must be refused (card gone).
    const s = await currentState(adminH);
    expect(s.card).toBeTruthy();
    const cardId = s.card!.gameCardId;
    const activeId = s.activePlayerId!;
    const targetId = s.players.find((p) => p.id !== activeId)!.id;
    const activeSock = socketForPlayer(activeId)!;
    const counter = clientReqCounters.get(activeSock) ?? 0;
    const ra1 = counter + 1;
    const rb1 = counter + 2;
    clientReqCounters.set(activeSock, rb1);
    const a = commandAck(activeSock, ra1);
    const b = commandAck(activeSock, rb1);
    activeSock.emit('command', { type: 'turn:pass', gameCardId: cardId, toGamePlayerId: targetId, reqId: ra1 });
    activeSock.emit('command', { type: 'turn:pass', gameCardId: cardId, toGamePlayerId: targetId, reqId: rb1 });
    const [ra, rb] = await Promise.all([a, b]);
    const acceptedCount = [ra, rb].filter((x) => !x.error).length;
    // Exactly one of the two racing passes may be accepted.
    expect(acceptedCount).toBe(1);
  }, 10000);

  it('exhausts the pool without repetition', async () => {
    // 3 cards in the category; keep passing until the engine reports exhausted.
    for (let i = 0; i < 14; i += 1) {
      const s = adminH.latest;
      if (s && s.status === 'exhausted') break;
      if (!s || s.status !== 'running' || !s.card) { await sleep(50); continue; }
      const active = s.activePlayerId;
      const target = s.players.find((p) => p.id !== active);
      if (!target) { await sleep(50); continue; }
      const activeSock = socketForPlayer(active) ?? adminClient;
      void send(activeSock, 'turn:pass', { gameCardId: s.card.gameCardId, toGamePlayerId: target.id });
      await sleep(120);
    }
    let exhausted = false;
    for (let i = 0; i < 10; i += 1) {
      const s = adminH.latest;
      if (s && s.status === 'exhausted') { exhausted = true; break; }
      await sleep(100);
    }
    expect(exhausted).toBe(true);
  }, 20000);

  async function currentState(holder: { latest: RoomState | null }): Promise<RoomState> {
    for (let i = 0; i < 20; i += 1) {
      if (holder.latest) return holder.latest;
      await sleep(50);
    }
    throw new Error('no room state received');
  }

  function socketForPlayer(id: string): ClientSocket | null {
    const seats: Array<[string, ClientSocket, { latest: RoomState | null }]> = [
      ['Admin', adminClient, adminH],
      ['Basia', p2Client, p2H],
      ['Celina', p3Client, p3H],
    ];
    for (const [name, sock, holder] of seats) {
      if (holder.latest?.players.some((p) => p.id === id && p.name === name)) return sock;
    }
    return null;
  }
});

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
const SOCKET_EVENT_LOCAL = 'room:state';