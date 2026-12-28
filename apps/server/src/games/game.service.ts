import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { Game, GamePlayer } from '../db/schema';
import { skipVotes, skipBallots, gameCards, gameCategories, cardViews, gamePlayers, players, games, invites, cards, categories } from '../db/schema';
import { DATABASE, POOL } from '../db/database.module';
import type { Database } from '../db/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import {
  EngineError,
  createState,
  reduce,
  type EngineState,
  type Effect,
  type Command as EngineCommand,
  type SkipVote as EngineVote,
} from '@cardgame/game-engine';
import { selectCard } from './card.selection';
import { buildRoomState, type RoomPlayerMeta } from '../rooms/room.state';
import { RoomBroadcaster } from '../rooms/room.broadcast';
import { generateToken, hashToken } from '../auth/tokens';
import { verifyPassword } from '../auth/password';
import { normalizeName, isAvatarKey } from './identity';

export interface InviteInfo {
  gameId: string;
  name: string;
  hasPassword: boolean;
}

export interface JoinResult {
  gamePlayerId: string;
  gameId: string;
  sessionToken: string;
}

export interface CommandResult {
  ok: boolean;
  error?: string;
}

@Injectable()
export class GameService {
  private locks = new Map<string, Promise<unknown>>();
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(POOL) private readonly pool: Pool,
    private readonly broadcaster: RoomBroadcaster,
  ) {}

  /* ---------- serialisation per game ---------- */
  private withLock<T>(gameId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(gameId) ?? Promise.resolve();
    const run = previous.then(() => fn());
    this.locks.set(gameId, run.catch(() => undefined));
    return run;
  }

  /* ---------- persistence helpers ---------- */
  private loadGame(gameId: string): Promise<Game | undefined> {
    return this.db.select().from(games).where(eq(games.id, gameId)).then((r) => r[0]);
  }

  private loadEngine(game: Game): EngineState {
    if (game.engineState && typeof game.engineState === 'object') {
      return game.engineState as EngineState;
    }
    return createState({
      skipThreshold: game.skipThreshold,
      repetitionEnabled: game.repetitionEnabled,
    });
  }

  private async saveGame(game: Game, state: EngineState): Promise<void> {
    const now = new Date();
    await this.db
      .update(games)
      .set({
        engineState: state as never,
        status: state.status,
        activeGamePlayerId: state.activePlayerId,
        startedAt: game.startedAt ?? (state.status === 'running' ? now : undefined),
        endedAt: state.status === 'ended' ? now : undefined,
        stateVersion: sql`${games.stateVersion} + 1`,
      })
      .where(eq(games.id, game.id));
  }

  /* ---------- invite ---------- */
  async adminCreateGame(opts: {
    adminId: string;
    adminName: string;
    adminAvatar: string;
    name: string;
    password?: string;
    categoryIds: string[];
    skipThreshold: number;
  }): Promise<{ gameId: string; adminSeatId: string; adminToken: string; code: string }> {
    const { hashPassword } = await import('../auth/password');
    const admin = await this.findOrCreatePerson(opts.adminName, opts.adminAvatar);
    const [game] = await this.db
      .insert(games)
      .values({
        adminId: opts.adminId,
        name: opts.name,
        passwordHash: opts.password ? await hashPassword(opts.password) : null,
        skipThreshold: opts.skipThreshold,
        queueMode: 'join',
      })
      .returning();
    if (!game) throw new Error('CREATE_FAILED');

    for (const categoryId of opts.categoryIds) {
      await this.db.insert(gameCategories).values({ gameId: game.id, categoryId });
    }

    const token = generateToken();
    const [seat] = await this.db
      .insert(gamePlayers)
      .values({
        gameId: game.id,
        playerId: admin.id,
        sessionTokenHash: hashToken(token),
        queuePosition: 1,
        isAdmin: true,
      })
      .returning();
    if (!seat) throw new Error('CREATE_FAILED');

    const engineState = reduce(createState({ skipThreshold: opts.skipThreshold }), { type: 'join', playerId: seat.id }, Date.now()).state;
    await this.saveGame(game, engineState);
    const code = await this.createInvite(game.id, seat.id);
    return { gameId: game.id, adminSeatId: seat.id, adminToken: token, code };
  }

  /* ---------- invite lookups ---------- */
  async findInvite(code: string): Promise<InviteInfo | null> {
    const [row] = await this.db
      .select({ gameId: games.id, name: games.name, passwordHash: games.passwordHash, expiresAt: invites.expiresAt })
      .from(invites)
      .innerJoin(games, eq(games.id, invites.gameId))
      .where(eq(invites.code, code));
    if (!row || row.expiresAt.getTime() <= Date.now()) return null;
    return { gameId: row.gameId, name: row.name, hasPassword: row.passwordHash != null };
  }

  async createInvite(gameId: string, seatId: string | null): Promise<string> {
    const code = randomCode();
    await this.db.insert(invites).values({
      code,
      gameId,
      createdBy: seatId,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    return code;
  }

  async seatsForUsername(username: string): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ avatarKey: players.avatarKey })
      .from(players)
      .where(eq(players.nameNormalized, normalizeName(username)))
      .orderBy(asc(players.avatarKey));
    return rows.map((r) => r.avatarKey);
  }

  /* ---------- join ---------- */
  async join(
    code: string,
    username: string,
    avatarKey: string,
    password: string | undefined,
    hasAdminSession = false,
  ): Promise<JoinResult> {
    const invite = await this.findInvite(code);
    if (!invite) throw new Error('INVITE_UNKNOWN');
    if (invite.hasPassword && !password) throw new Error('PASSWORD_REQUIRED');
    if (!username.trim()) throw new Error('BAD_USERNAME');
    if (!isAvatarKey(avatarKey)) throw new Error('BAD_AVATAR');

    return this.withLock(invite.gameId, async () => {
      const game = await this.loadGame(invite.gameId);
      if (!game) throw new Error('GAME_UNKNOWN');
      if (game.status === 'ended') throw new Error('GAME_ENDED');
      if (game.passwordHash && !(await verifyPassword(game.passwordHash, password ?? ''))) {
        throw new Error('BAD_PASSWORD');
      }

      const person = await this.findOrCreatePerson(username, avatarKey);
      const token = generateToken();

      const [existing] = await this.db
        .select()
        .from(gamePlayers)
        .where(and(eq(gamePlayers.gameId, game.id), eq(gamePlayers.playerId, person.id)));

      let seat: GamePlayer;
      if (existing) {
        // Name + avatar is enough to reclaim a seat, but not the administrator's.
        if (existing.isAdmin && !hasAdminSession) throw new Error('ADMIN_SEAT');
        const [updated] = await this.db
          .update(gamePlayers)
          .set({ sessionTokenHash: hashToken(token), disconnectedAt: null })
          .where(eq(gamePlayers.id, existing.id))
          .returning();
        if (!updated) throw new Error('JOIN_FAILED');
        seat = updated;
      } else {
        const { max } = (await this.pool.query<{ max: number | null }>(
          'SELECT max(queue_position) AS max FROM game_players WHERE game_id = $1',
          [game.id],
        )).rows[0] ?? { max: null };
        const [created] = await this.db
          .insert(gamePlayers)
          .values({
            gameId: game.id,
            playerId: person.id,
            sessionTokenHash: hashToken(token),
            queuePosition: (max ?? 0) + 1,
          })
          .returning();
        if (!created) throw new Error('JOIN_FAILED');
        seat = created;
      }

      let state = this.loadEngine(game);
      if (!state.players[seat.id]) {
        state = reduce(state, { type: 'join', playerId: seat.id }, Date.now()).state;
      }
      await this.saveGame(game, state);
      return { gamePlayerId: seat.id, gameId: game.id, sessionToken: token };
    });
  }

  /* ---------- socket connect/disconnect ---------- */
  async setConnected(gameId: string, seatId: string, connected: boolean): Promise<void> {
    await this.withLock(gameId, async () => {
      const game = await this.loadGame(gameId);
      if (!game) return;
      const now = Date.now();
      const next = connected
        ? reduce(this.loadEngine(game), { type: 'reconnect', playerId: seatId }, now)
        : reduce(this.loadEngine(game), { type: 'disconnect', playerId: seatId }, now);
      await this.db
        .update(gamePlayers)
        .set({ disconnectedAt: connected ? null : new Date(now) })
        .where(eq(gamePlayers.id, seatId));
      await this.saveGame(game, next.state);
      await this.broadcast(game.id, next.state);
    });
  }

  /* ---------- engine command ---------- */
  async handleCommand(gameId: string, cmd: EngineCommand): Promise<CommandResult> {
    return this.withLock(gameId, async () => {
      const game = await this.loadGame(gameId);
      if (!game) return { ok: false, error: 'GAME_UNKNOWN' };
      const now = Date.now();
      let state = this.loadEngine(game);
      let result: { state: EngineState; effects: Effect[] };
      try {
        result = reduce(state, cmd, now);
      } catch (e) {
        if (e instanceof EngineError) return { ok: false, error: e.code };
        throw e;
      }
      state = await this.applyEffects(game, result.state, result.effects, now);
      await this.saveGame(game, state);
      await this.broadcast(game.id, state);
      return { ok: true };
    });
  }

  /* ---------- reorder (admin, lobby only) ---------- */
  async reorderQueue(gameId: string, adminSeat: string, orderedSeatIds: string[]): Promise<CommandResult> {
    return this.withLock(gameId, async () => {
      const game = await this.loadGame(gameId);
      if (!game) return { ok: false, error: 'GAME_UNKNOWN' };
      const seats = await this.db.select().from(gamePlayers).where(eq(gamePlayers.gameId, gameId));
      const admin = seats.find((s) => s.id === adminSeat && s.isAdmin);
      if (!admin) return { ok: false, error: 'NOT_ACTIVE' };
      if (game.status !== 'lobby' && game.queueMode !== 'custom') return { ok: false, error: 'NOT_RUNNING' };
      if (orderedSeatIds.length !== seats.length || new Set(orderedSeatIds).size !== orderedSeatIds.length) {
        return { ok: false, error: 'BAD_REORDER' };
      }
      for (const id of orderedSeatIds) {
        if (!seats.some((s) => s.id === id)) return { ok: false, error: 'BAD_REORDER' };
      }
      await this.db.transaction(async (tx) => {
        // (game_id, queue_position) is unique, so park every seat on a negative
        // position first; otherwise swapping two seats collides mid-update.
        for (let i = 0; i < orderedSeatIds.length; i += 1) {
          await tx.update(gamePlayers).set({ queuePosition: -(i + 1) }).where(eq(gamePlayers.id, orderedSeatIds[i]!));
        }
        for (let i = 0; i < orderedSeatIds.length; i += 1) {
          await tx.update(gamePlayers).set({ queuePosition: i + 1 }).where(eq(gamePlayers.id, orderedSeatIds[i]!));
        }
      });
      // Rebuild engine queue order to match.
      const state = this.loadEngine(game);
      const ordered = orderedSeatIds.slice();
      const engineQueue = state.queue;
      const updated: typeof engineQueue = ordered.filter((id) => engineQueue.includes(id)).concat(
        engineQueue.filter((id) => !ordered.includes(id)),
      );
      const rebuilt: EngineState = { ...state, queue: updated };
      await this.saveGame(game, rebuilt);
      await this.broadcast(game.id, rebuilt);
      return { ok: true };
    });
  }

  /* ---------- command for timers ---------- */
  async tick(gameId: string): Promise<void> {
    await this.handleCommand(gameId, { type: 'advance' });
  }

  /** Current snapshot for a socket on (re)connect; does not emit. */
  async getRoomState(gameId: string) {
    const game = await this.loadGame(gameId);
    if (!game) return null;
    return this.buildRoomState(game.id, this.loadEngine(game));
  }

  async isSeatAdmin(gameId: string, seatId: string): Promise<boolean> {
    const [seat] = await this.db
      .select({ isAdmin: gamePlayers.isAdmin })
      .from(gamePlayers)
      .where(and(eq(gamePlayers.gameId, gameId), eq(gamePlayers.id, seatId)));
    return seat?.isAdmin ?? false;
  }

  /** Resolve a player session token to { seatId, gameId } or null. */
  async resolveSeat(token: string): Promise<{ seatId: string; gameId: string } | null> {
    const [seat] = await this.db
      .select({ id: gamePlayers.id, gameId: gamePlayers.gameId })
      .from(gamePlayers)
      .where(eq(gamePlayers.sessionTokenHash, hashToken(token)))
      .limit(1);
    return seat ? { seatId: seat.id, gameId: seat.gameId } : null;
  }

  /* ---------- effects → database ---------- */
  private async applyEffects(
    game: Game,
    state: EngineState,
    effects: Effect[],
    now: number,
  ): Promise<EngineState> {
    let next = state;

    for (const eff of effects) {
      switch (eff.type) {
        case 'card-closed':
          await this.closeCard(eff, now);
          break;
        case 'deal': {
          next = await this.dealFor(game, eff.forPlayerId, now, next);
          break;
        }
        case 'vote-started': {
          next = await this.openVote(next, now);
          break;
        }
        case 'vote-resolved': {
          await this.db
            .update(skipVotes)
            .set({ result: eff.result === 'succeeded' ? 'passed' : eff.result })
            .where(eq(skipVotes.id, eff.voteId));
          break;
        }
        case 'exhausted':
          break;
        case 'active':
        case 'skipped-count':
          break;
      }
    }

    // Keep ballots in sync with any open vote's answers.
    if (next.vote) await this.upsertVote(next.vote);
    return next;
  }

  private async closeCard(eff: Extract<Effect, { type: 'card-closed' }>, now: number): Promise<void> {
    await this.db
      .update(gameCards)
      .set({
        outcome: eff.outcome,
        playedById: eff.playedBy ?? undefined,
        passedToId: eff.passedTo ?? undefined,
        resolvedAt: new Date(now),
      })
      .where(eq(gameCards.id, eff.gameCardId));
  }

  private async openVote(state: EngineState, now: number): Promise<EngineState> {
    const vote = state.vote;
    if (!vote) return state;
    const id = randomUUID();
    const next = { ...state, vote: { ...vote, id } as EngineVote };
    const deadline = new Date(vote.deadline);
    const [created] = await this.db
      .insert(skipVotes)
      .values({ id, gameCardId: vote.cardId, required: vote.required, openedAt: new Date(now), deadlineAt: deadline })
      .returning();
    if (!created) return state;
    for (const seatId of vote.eligible) {
      await this.db.insert(skipBallots).values({ voteId: id, gamePlayerId: seatId }).onConflictDoNothing();
    }
    return next;
  }

  private async upsertVote(vote: EngineVote): Promise<void> {
    for (const [seatId, answer] of Object.entries(vote.answers)) {
      await this.db
        .update(skipBallots)
        .set({ answer: answer as 'agree' | 'disagree' | 'dismiss', answeredAt: new Date() })
        .where(and(eq(skipBallots.voteId, vote.id), eq(skipBallots.gamePlayerId, seatId)));
    }
  }

  private async dealFor(
    game: Game,
    seatId: string,
    now: number,
    state: EngineState,
  ): Promise<EngineState> {
    const cardId = await selectCard(this.pool, game.id, {
      repetition: state.config.repetitionEnabled,
      excludeCardId: undefined,
    });
    if (!cardId) {
      // Pool exhausted: without repetition this ends the game.
      return reduce(state, { type: 'exhaust' }, now).state;
    }
    const player = await this.pool.query<{ player_id: string }>(
      'SELECT player_id FROM game_players WHERE id = $1',
      [seatId],
    );
    const playerId = player.rows[0]?.player_id;
    const nextSeq = (await this.pool.query<{ max: number | null }>(
      'SELECT COALESCE(max(seq), 0) AS max FROM game_cards WHERE game_id = $1',
      [game.id],
    )).rows[0]?.max ?? 0;

    const [row] = await this.db
      .insert(gameCards)
      .values({ gameId: game.id, cardId, seq: nextSeq + 1, activePlayerId: seatId, dealtAt: new Date(now) })
      .returning();
    if (!row) return state;

    // Views for every connected seat.
    const connected = Object.keys(state.players).filter((id) => state.players[id]?.connected);
    const seatToPlayer = new Map<string, string>([...(playerId ? [[seatId, playerId] as [string, string]] : [])]);
    if (connected.length > 0) {
      const seatRows = await this.pool.query<{ id: string; player_id: string }>(
        `SELECT id, player_id FROM game_players WHERE game_id = $1 AND id = ANY($2)`,
        [game.id, connected],
      );
      for (const s of seatRows.rows) seatToPlayer.set(s.id, s.player_id);
    }
    for (const seat of connected) {
      const pid = seatToPlayer.get(seat);
      if (!pid) continue;
      await this.db
        .insert(cardViews)
        .values({ gameCardId: row.id, playerId: pid, cardId, gameId: game.id })
        .onConflictDoNothing();
    }
    return reduce(state, { type: 'deal', gameCardId: row.id, forPlayerId: seatId }, now).state;
  }

  /* ---------- broadcast ---------- */
  private async broadcast(gameId: string, state: EngineState): Promise<void> {
    const room = await this.buildRoomState(gameId, state);
    this.broadcaster.emitRoom(gameId, room);
    this.armTimers(gameId, state);
  }

  private async buildRoomState(gameId: string, state: EngineState) {
    const meta = new Map<string, RoomPlayerMeta>();
    const { rows } = await this.pool.query<{
      id: string; name: string; avatar_key: string; is_admin: boolean;
      connected: boolean; received: number; skipped: number;
    }>(
      `SELECT gp.id,
              p.name,
              p.avatar_key,
              gp.is_admin,
              gp.disconnected_at IS NULL AS connected,
              count(DISTINCT gc2.id) FILTER (WHERE gc2.outcome = 'passed' AND gc2.passed_to_id = gp.id) AS received,
              count(DISTINCT gc3.id) FILTER (WHERE gc3.outcome = 'skipped' AND gc3.active_game_player_id = gp.id) AS skipped
       FROM game_players gp
       JOIN players p ON p.id = gp.player_id
       LEFT JOIN game_cards gc2 ON gc2.game_id = gp.game_id AND gc2.passed_to_id = gp.id
       LEFT JOIN game_cards gc3 ON gc3.game_id = gp.game_id AND gc3.outcome = 'skipped' AND gc3.active_game_player_id = gp.id
       WHERE gp.game_id = $1
       GROUP BY gp.id, p.name, p.avatar_key, gp.is_admin, gp.disconnected_at
       ORDER BY gp.queue_position`,
      [gameId],
    );
    for (const r of rows) {
      meta.set(r.id, {
        name: r.name,
        avatar: r.avatar_key,
        isAdmin: r.is_admin,
        connected: r.connected,
        received: Number(r.received ?? 0),
        skipped: Number(r.skipped ?? 0),
      });
    }

    let cardText: { text: string; category: string } | null = null;
    if (state.card) {
      const [c] = await this.db
        .select({ text: cards.text, category: categories.name })
        .from(gameCards)
        .innerJoin(cards, eq(cards.id, gameCards.cardId))
        .innerJoin(categories, eq(categories.id, cards.categoryId))
        .where(eq(gameCards.id, state.card.gameCardId));
      cardText = c ?? null;
    }
    return buildRoomState(state, meta, cardText, this.broadcaster.nextVersion(gameId));
  }

  /* ---------- timers ---------- */
  private armTimers(gameId: string, state: EngineState): void {
    const due = this.nextDeadline(state);
    const existing = this.timers.get(gameId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(gameId);
    }
    if (due === null) return;
    const delay = Math.max(1, due - Date.now());
    const timer = setTimeout(() => {
      this.timers.delete(gameId);
      this.tick(gameId).catch((err: unknown) => console.error('Timer error', err));
    }, delay);
    this.timers.set(gameId, timer);
  }

  private nextDeadline(state: EngineState): number | null {
    const candidates: number[] = [];
    if (state.vote) candidates.push(state.vote.deadline);
    if (state.status === 'running' && state.activeGraceDueAt !== null) candidates.push(state.activeGraceDueAt);
    return candidates.length ? Math.min(...candidates) : null;
  }

  private async findOrCreatePerson(name: string, avatarKey: string) {
    const normalized = normalizeName(name);
    const [existing] = await this.db
      .select()
      .from(players)
      .where(and(eq(players.nameNormalized, normalized), eq(players.avatarKey, avatarKey)));
    if (existing) return existing;
    const [created] = await this.db.insert(players).values({ name, nameNormalized: normalized, avatarKey }).returning();
    if (!created) throw new Error('JOIN_FAILED');
    return created;
  }

  /** After a restart, no timers or sockets survive: running games come back paused. */
  async recoverAfterRestart(): Promise<void> {
    const rows = await this.db.select().from(games).where(sql`status <> 'ended'`);
    for (const game of rows) {
      const state = this.loadEngine(game);
      if (state.vote) {
        await this.db.update(skipVotes).set({ result: 'cancelled' }).where(eq(skipVotes.id, state.vote.id));
      }
      const players: EngineState['players'] = {};
      for (const id of state.queue) players[id] = { connected: false, disconnectedAt: Date.now() };
      await this.db.update(gamePlayers).set({ disconnectedAt: new Date() }).where(eq(gamePlayers.gameId, game.id));
      await this.saveGame(game, {
        ...state,
        status: state.status === 'running' ? 'paused' : state.status,
        players,
        vote: null,
        activeGraceDueAt: null,
      });
    }
  }
}

function randomCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}