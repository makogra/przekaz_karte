/**
 * The pure, deterministic game engine.
 *
 * The engine is a reducer: `reduce(state, command, now) -> { state, effects }`.
 * It has no I/O and reads no clock; time is passed in (`now`, epoch ms), so every
 * rule is testable without databases or sockets (docs/architecture.md §3).
 *
 * The engine does NOT choose cards. When it needs a new card it emits a `deal`
 * effect; the orchestrator (the game service, or a test) picks the card and feeds
 * it back with a `deal` command. Exhaustion is signalled by an `exhaust` command.
 */

export type GameStatus = 'lobby' | 'running' | 'paused' | 'exhausted' | 'ended';

export type VoteAnswer = 'agree' | 'disagree' | 'dismiss';
export type CardOutcome = 'passed' | 'skipped' | 'abandoned';
export type VoteResult = 'succeeded' | 'failed' | 'cancelled';

export interface EngineConfig {
  /** Agreements required for a skip to pass (architecture: skip threshold, default 1). */
  skipThreshold: number;
  /** How long a skip vote stays open before it fails (assumed 20 s). */
  voteTimeoutMs: number;
  /** How long an active player may stay disconnected before their card is abandoned (10 s). */
  graceMs: number;
  /** Whether the card pool may repeat once exhausted. */
  repetitionEnabled: boolean;
}

export interface EnginePlayer {
  connected: boolean;
  disconnectedAt: number | null;
}

export interface SkipVote {
  id: string;
  cardId: string;
  activePlayerId: string;
  openedAt: number;
  deadline: number;
  required: number;
  eligible: string[];
  answers: Record<string, VoteAnswer>;
}

export interface ActiveCard {
  gameCardId: string;
}

export interface EngineState {
  status: GameStatus;
  config: EngineConfig;
  players: Record<string, EnginePlayer>;
  queue: string[];
  activePlayerId: string | null;
  card: ActiveCard | null;
  /** Epoch ms by which the active player must reconnect, or null. */
  activeGraceDueAt: number | null;
  vote: SkipVote | null;
  /** Cards whose skip vote failed; POMIŃ is disabled for them. */
  failedSkipCards: string[];
}

export type Command =
  | { type: 'start'; actor: string }
  | { type: 'join'; playerId: string }
  | { type: 'pass'; actor: string; gameCardId: string; to: string }
  | { type: 'skip:request'; actor: string; gameCardId: string }
  | { type: 'skip:answer'; actor: string; voteId: string; answer: VoteAnswer }
  | { type: 'advance' }
  | { type: 'disconnect'; playerId: string }
  | { type: 'reconnect'; playerId: string }
  | { type: 'pause'; actor: string }
  | { type: 'resume'; actor: string }
  | { type: 'end' }
  | { type: 'enableRepetition' }
  | { type: 'deal'; gameCardId: string; forPlayerId: string }
  | { type: 'exhaust' };

export type Effect =
  | { type: 'card-closed'; gameCardId: string; outcome: CardOutcome; playedBy: string | null; passedTo: string | null }
  | { type: 'deal'; forPlayerId: string }
  | { type: 'active'; playerId: string }
  | { type: 'vote-started'; voteId: string; cardId: string }
  | { type: 'vote-resolved'; voteId: string; result: VoteResult }
  | { type: 'skipped-count'; playerId: string }
  | { type: 'exhausted' };

export interface EngineResult {
  state: EngineState;
  effects: Effect[];
}

/** Error codes the client maps to Polish messages. */
export type EngineErrorCode =
  | 'NOT_RUNNING'
  | 'NOT_ACTIVE'
  | 'ACTOR_UNKNOWN'
  | 'CARD_MISMATCH'
  | 'PASS_TO_SELF'
  | 'UNKNOWN_RECIPIENT'
  | 'VOTE_IN_PROGRESS'
  | 'NO_ELIGIBLE_VOTERS'
  | 'SKIP_ALREADY_PENDING'
  | 'SKIP_DISABLED'
  | 'VOTE_UNKNOWN'
  | 'ALREADY_ANSWERED'
  | 'NOT_VOTER'
  | 'MIN_PLAYERS'
  | 'ALREADY_STARTED'
  | 'UNKNOWN_PLAYER';

export class EngineError extends Error {
  readonly code: EngineErrorCode;
  constructor(code: EngineErrorCode) {
    super(code);
    this.name = 'EngineError';
    this.code = code;
  }
}

export interface EngineDefaults {
  skipThreshold?: number;
  voteTimeoutMs?: number;
  graceMs?: number;
  repetitionEnabled?: boolean;
}

export const DEFAULT_CONFIG: Omit<EngineConfig, 'repetitionEnabled'> = {
  skipThreshold: 1,
  voteTimeoutMs: 20_000,
  graceMs: 10_000,
};

let voteCounter = 0;

export function createState(defaults: EngineDefaults = {}): EngineState {
  return {
    status: 'lobby',
    config: {
      skipThreshold: defaults.skipThreshold ?? DEFAULT_CONFIG.skipThreshold,
      voteTimeoutMs: defaults.voteTimeoutMs ?? DEFAULT_CONFIG.voteTimeoutMs,
      graceMs: defaults.graceMs ?? DEFAULT_CONFIG.graceMs,
      repetitionEnabled: defaults.repetitionEnabled ?? false,
    },
    players: {},
    queue: [],
    activePlayerId: null,
    card: null,
    activeGraceDueAt: null,
    vote: null,
    failedSkipCards: [],
  };
}

function fail(code: EngineErrorCode): never {
  throw new EngineError(code);
}

function connectedIds(state: EngineState): string[] {
  return state.queue.filter((id) => state.players[id]?.connected === true);
}

/** First player connected after `fromIndex`, wrapping around the queue. */
function nextConnectedFrom(state: EngineState, fromIndex: number): string | null {
  const n = state.queue.length;
  if (n === 0) return null;
  for (let step = 1; step <= n; step += 1) {
    const id = state.queue[(fromIndex + step) % n];
    if (id !== undefined && state.players[id]?.connected) return id;
  }
  return null;
}

function agreeCount(vote: SkipVote): number {
  return Object.values(vote.answers).filter((a) => a === 'agree').length;
}

function remainingEligible(vote: SkipVote): string[] {
  return vote.eligible.filter((id) => vote.answers[id] === undefined);
}

function canStillSucceed(vote: SkipVote): boolean {
  return agreeCount(vote) + remainingEligible(vote).length >= vote.required;
}

function requireRunning(state: EngineState): void {
  if (state.status === 'lobby' || state.status === 'paused' || state.status === 'ended') {
    fail('NOT_RUNNING');
  }
}

function closeVote(state: EngineState, result: VoteResult, effects: Effect[]): EngineState {
  const vote = state.vote;
  if (!vote) return state;
  effects.push({ type: 'vote-resolved', voteId: vote.id, result });
  const next = { ...state, vote: null };
  if (result === 'failed') {
    next.failedSkipCards = [...next.failedSkipCards, vote.cardId];
  }
  return next;
}

/** Deals the turn to `playerId`: they become active with a fresh card. */
function handTurn(state: EngineState, playerId: string): EngineState {
  return {
    ...state,
    activePlayerId: playerId,
    card: null,
    activeGraceDueAt: null,
    vote: null,
  };
}

/** Ends in a pause when there is nobody connected left to be active. */
function maybePause(state: EngineState, effects: Effect[]): EngineState {
  if (connectedIds(state).length === 0) {
    if (state.vote) effects.push({ type: 'vote-resolved', voteId: state.vote.id, result: 'cancelled' });
    return { ...state, status: 'paused', activePlayerId: null, card: null, vote: null, activeGraceDueAt: null };
  }
  return state;
}

export function reduce(state: EngineState, command: Command, now: number): EngineResult {
  // Time-based resolution runs first so a reducer call reflects elapsed time.
  // (Only meaningful for the timeout command, applied explicitly below.)
  const effects: Effect[] = [];

  switch (command.type) {
    case 'join': {
      if (state.players[command.playerId]) fail('UNKNOWN_PLAYER');
      return {
        state: {
          ...state,
          players: {
            ...state.players,
            [command.playerId]: { connected: true, disconnectedAt: null },
          },
          queue: [...state.queue, command.playerId],
        },
        effects,
      };
    }

    case 'start': {
      if (state.status !== 'lobby') fail('ALREADY_STARTED');
      if (!state.players[command.actor]) fail('ACTOR_UNKNOWN');
      const first = state.queue.find((id) => state.players[id]?.connected) ?? null;
      if (!first || connectedIds(state).length < 2) fail('MIN_PLAYERS');
      const next = handTurn({ ...state, status: 'running' }, first);
      effects.push({ type: 'active', playerId: first });
      effects.push({ type: 'deal', forPlayerId: first });
      return { state: next, effects };
    }

    case 'pass': {
      requireRunning(state);
      if (state.activePlayerId !== command.actor) fail('NOT_ACTIVE');
      if (state.vote) fail('VOTE_IN_PROGRESS'); // PRZEKAŽ is disabled while a vote is open.
      const card = state.card;
      if (!card || card.gameCardId !== command.gameCardId) fail('CARD_MISMATCH');
      if (!state.players[command.to]) fail('UNKNOWN_RECIPIENT');
      if (command.actor === command.to) fail('PASS_TO_SELF');

      effects.push({
        type: 'card-closed',
        gameCardId: card.gameCardId,
        outcome: 'passed',
        playedBy: command.actor,
        passedTo: command.to,
      });

      const idx = state.queue.indexOf(command.actor);
      const nextActive = nextConnectedFrom(state, idx);
      let next: EngineState = { ...state, card: null, vote: null, activeGraceDueAt: null };
      if (nextActive) {
        next.activePlayerId = nextActive;
        effects.push({ type: 'active', playerId: nextActive });
        effects.push({ type: 'deal', forPlayerId: nextActive });
      } else {
        next = maybePause(next, effects);
      }
      return { state: next, effects };
    }

    case 'skip:request': {
      requireRunning(state);
      if (state.activePlayerId !== command.actor) fail('NOT_ACTIVE');
      const card = state.card;
      if (!card || card.gameCardId !== command.gameCardId) fail('CARD_MISMATCH');
      if (state.vote) fail('SKIP_ALREADY_PENDING');
      if (state.failedSkipCards.includes(command.gameCardId)) fail('SKIP_DISABLED');

      const eligible = connectedIds(state).filter((id) => id !== command.actor);
      if (eligible.length === 0) fail('NO_ELIGIBLE_VOTERS');

      const required = Math.min(state.config.skipThreshold, eligible.length);
      const vote: SkipVote = {
        id: `vote-${++voteCounter}`,
        cardId: command.gameCardId,
        activePlayerId: command.actor,
        openedAt: now,
        deadline: now + state.config.voteTimeoutMs,
        required,
        eligible,
        answers: {},
      };
      effects.push({ type: 'vote-started', voteId: vote.id, cardId: command.gameCardId });
      return { state: { ...state, vote }, effects };
    }

    case 'skip:answer': {
      requireRunning(state);
      const vote = state.vote;
      if (!vote || vote.id !== command.voteId) fail('VOTE_UNKNOWN');
      if (!vote.eligible.includes(command.actor)) fail('NOT_VOTER');
      if (vote.answers[command.actor] !== undefined) fail('ALREADY_ANSWERED');

      const answers = { ...vote.answers, [command.actor]: command.answer };
      const updated: SkipVote = { ...vote, answers };

      if (agreeCount(updated) >= updated.required) {
        // Succeeded: card skipped, same player deals a new card.
        effects.push({ type: 'card-closed', gameCardId: updated.cardId, outcome: 'skipped', playedBy: updated.activePlayerId, passedTo: null });
        effects.push({ type: 'skipped-count', playerId: updated.activePlayerId });
        let next = closeVote({ ...state, vote: updated }, 'succeeded', effects);
        next = handTurn(next, updated.activePlayerId);
        effects.push({ type: 'deal', forPlayerId: updated.activePlayerId });
        return { state: next, effects };
      }

      if (!canStillSucceed(updated)) {
        // Failed: player keeps the card; POMIŃ is disabled for it.
        let next = closeVote({ ...state, vote: updated }, 'failed', effects);
        next = { ...next, card: state.card, activePlayerId: state.activePlayerId };
        return { state: next, effects };
      }

      return { state: { ...state, vote: updated }, effects };
    }

    case 'advance': {
      let next = state;
      if (next.vote && now >= next.vote.deadline) {
        next = closeVote(next, 'failed', effects); // vote fails on timeout (silent voters)
      }
      if (next.status === 'running' && next.activeGraceDueAt !== null && now >= next.activeGraceDueAt) {
        next = expireActiveGrace(next, effects);
      }
      return { state: next, effects };
    }

    case 'disconnect': {
      const player = state.players[command.playerId];
      if (!player) fail('UNKNOWN_PLAYER');
      const next: EngineState = {
        ...state,
        players: { ...state.players, [command.playerId]: { connected: false, disconnectedAt: now } },
      };
      // The active player gets a grace to reconnect (handled on `advance`); a
      // pause only happens when the grace expires with nobody left connected.
      if (command.playerId === next.activePlayerId && next.activeGraceDueAt === null) {
        return { state: { ...next, activeGraceDueAt: now + next.config.graceMs }, effects };
      }
      return { state: next, effects };
    }

    case 'reconnect': {
      const player = state.players[command.playerId];
      if (!player) fail('UNKNOWN_PLAYER');
      let next: EngineState = {
        ...state,
        players: { ...state.players, [command.playerId]: { connected: true, disconnectedAt: null } },
      };
      // Reconnecting the active player inside grace cancels the abandonment.
      if (command.playerId === next.activePlayerId) {
        next = { ...next, activeGraceDueAt: null };
      }
      return { state: next, effects };
    }

    case 'pause': {
      requireRunning(state); // also allows exhausted -> paused? keep simple
      let next: EngineState = { ...state, status: 'paused' };
      if (next.vote) {
        // Pausing cancels an open vote; it may be requested again after resume.
        next = closeVote({ ...state, status: 'paused' }, 'cancelled', effects);
      }
      return { state: next, effects };
    }

    case 'resume': {
      if (state.status !== 'paused') return { state, effects };
      const next: EngineState = { ...state, status: 'running' };
      // Everyone dropping leaves nobody active; hand the turn to someone present.
      if (!next.activePlayerId) next.activePlayerId = connectedIds(next)[0] ?? null;
      if (next.activePlayerId && !next.card) {
        effects.push({ type: 'deal', forPlayerId: next.activePlayerId });
      }
      return { state: next, effects };
    }

    case 'end': {
      return {
        state: {
          ...state,
          status: 'ended',
          activePlayerId: null,
          card: null,
          vote: null,
          activeGraceDueAt: null,
        },
        effects,
      };
    }

    case 'enableRepetition': {
      let next: EngineState = {
        ...state,
        config: { ...state.config, repetitionEnabled: true },
      };
      if (next.status === 'exhausted') {
        next = { ...next, status: 'running' };
        if (next.activePlayerId) {
          effects.push({ type: 'deal', forPlayerId: next.activePlayerId });
        }
      }
      return { state: next, effects };
    }

    case 'deal': {
      // The orchestrator supplies the freshly selected card for `forPlayerId`.
      let next: EngineState = { ...state, card: { gameCardId: command.gameCardId } };
      if (state.activeGraceDueAt !== null && state.activePlayerId === command.forPlayerId) {
        next = { ...next, activeGraceDueAt: null };
      }
      return { state: next, effects };
    }

    case 'exhaust': {
      effects.push({ type: 'exhausted' });
      // The player whose turn it is still holds the seat; repetition resumes them.
      return { state: { ...state, status: 'exhausted', card: null, vote: null, activeGraceDueAt: null }, effects };
    }
  }
}

function expireActiveGrace(state: EngineState, effects: Effect[]): EngineState {
  const abandonedId = state.activePlayerId;
  let next: EngineState = { ...state, activeGraceDueAt: null };
  if (state.card) {
    effects.push({
      type: 'card-closed',
      gameCardId: state.card.gameCardId,
      outcome: 'abandoned',
      playedBy: null,
      passedTo: null,
    });
  }
  if (next.vote) {
    next = closeVote(next, 'cancelled', effects);
  }
  if (abandonedId) {
    const idx = next.queue.indexOf(abandonedId);
    const nextPlayer = nextConnectedFrom(next, idx);
    next = { ...next, card: null, activePlayerId: null, vote: null };
    if (nextPlayer) {
      next.activePlayerId = nextPlayer;
      effects.push({ type: 'active', playerId: nextPlayer });
      effects.push({ type: 'deal', forPlayerId: nextPlayer });
    } else {
      next = maybePause(next, effects);
    }
  }
  return next;
}