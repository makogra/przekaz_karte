import { beforeEach, describe, expect, it } from 'vitest';
import {
  createState,
  EngineError,
  EngineState,
  reduce,
} from './engine';

let seq = 0;
function deal(state: EngineState, active: string): EngineState {
  seq += 1;
  return reduce(state, { type: 'deal', gameCardId: `G${seq}`, forPlayerId: active }, 0).state;
}

beforeEach(() => {
  seq = 0;
});

function setupGame(opts: { skipThreshold?: number } = {}): EngineState {
  let s = createState({ skipThreshold: opts.skipThreshold });
  for (const id of ['A', 'B', 'C', 'D']) {
    s = reduce(s, { type: 'join', playerId: id }, 0).state;
  }
  s = reduce(s, { type: 'start', actor: 'A' }, 0).state;
  return deal(s, s.activePlayerId ?? 'A');
}

describe('start', () => {
  it('refuses to start with fewer than two connected players', () => {
    let s = createState();
    s = reduce(s, { type: 'join', playerId: 'A' }, 0).state;
    expect(() => reduce(s, { type: 'start', actor: 'A' }, 0)).toThrow(EngineError);
  });

  it('starts with the first connected player active', () => {
    const s = setupGame();
    expect(s.status).toBe('running');
    expect(s.activePlayerId).toBe('A');
    expect(s.card?.gameCardId).toBe('G1');
  });
});

describe('pass', () => {
  it('refuses passing to yourself', () => {
    const s = setupGame();
    expect(() =>
      reduce(s, { type: 'pass', actor: 'A', gameCardId: 'G1', to: 'A' }, 0),
    ).toThrow(EngineError);
    try {
      reduce(s, { type: 'pass', actor: 'A', gameCardId: 'G1', to: 'A' }, 0);
    } catch (e) {
      expect((e as EngineError).code).toBe('PASS_TO_SELF');
    }
  });

  it('allows passing to a disconnected player', () => {
    let s = setupGame();
    s = reduce(s, { type: 'disconnect', playerId: 'B' }, 0).state;
    const { state, effects } = reduce(
      s,
      { type: 'pass', actor: 'A', gameCardId: 'G1', to: 'B' },
      0,
    );
    const closed = effects.find((e) => e.type === 'card-closed' && e.outcome === 'passed');
    expect(closed).toBeDefined();
    if (closed?.type === 'card-closed') expect(closed.passedTo).toBe('B');
    // Disconnected B is passed over; C becomes active next.
    expect(state.activePlayerId).toBe('C');
  });

  it('passes over disconnected players and wraps the queue', () => {
    let s = setupGame();
    // Disconnect B and D; queue A,B,C,D -> connected A,C.
    s = reduce(s, { type: 'disconnect', playerId: 'B' }, 0).state;
    s = reduce(s, { type: 'disconnect', playerId: 'D' }, 0).state;

    // A -> next connected is C.
    let r = reduce(s, { type: 'pass', actor: 'A', gameCardId: 'G1', to: 'C' }, 0);
    expect(r.state.activePlayerId).toBe('C');
    seq += 0;
    r = reduce(r.state, { type: 'deal', gameCardId: `G${++seq}`, forPlayerId: 'C' }, 0);
    // C -> next connected wraps back to A.
    r = reduce(r.state, { type: 'pass', actor: 'C', gameCardId: `G${seq}`, to: 'A' }, 0);
    expect(r.state.activePlayerId).toBe('A');
  });

  it('refuses a command that refers to an old card', () => {
    let s = setupGame();
    // A skips G1 successfully, getting a new card G2.
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0).state;
    const voted = reduce(s, { type: 'skip:answer', actor: 'B', voteId: s.vote!.id, answer: 'agree' }, 0);
    s = deal(voted.state, 'A');
    expect(s.card?.gameCardId).not.toBe('G1');
    // A now tries an old-card command.
    try {
      reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0);
      expect.unreachable('should throw');
    } catch (e) {
      expect((e as EngineError).code).toBe('CARD_MISMATCH');
    }
  });
});

describe('skip vote', () => {
  it('caps the threshold at the number of eligible voters', () => {
    const s = setupGame({ skipThreshold: 5 });
    const r = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0);
    expect(r.state.vote?.required).toBe(3); // only B, C, D are eligible
  });

  it('refuses POMIŃ when nobody else is connected', () => {
    let s = setupGame();
    s = reduce(s, { type: 'disconnect', playerId: 'B' }, 0).state;
    s = reduce(s, { type: 'disconnect', playerId: 'C' }, 0).state;
    s = reduce(s, { type: 'disconnect', playerId: 'D' }, 0).state;
    try {
      reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0);
      expect.unreachable('should throw');
    } catch (e) {
      expect((e as EngineError).code).toBe('NO_ELIGIBLE_VOTERS');
    }
  });

  it('succeeds when enough voters agree and deals a new card to the same player', () => {
    let s = setupGame({ skipThreshold: 1 });
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0).state;
    const r = reduce(s, { type: 'skip:answer', actor: 'B', voteId: s.vote!.id, answer: 'agree' }, 0);

    expect(r.state.failedSkipCards).not.toContain('G1');
    const closed = r.effects.find((e) => e.type === 'card-closed');
    expect(closed).toMatchObject({ outcome: 'skipped' });
    expect(r.effects.some((e) => e.type === 'skipped-count')).toBe(true);
    // The same player deals a new turn.
    expect(r.state.activePlayerId).toBe('A');
    expect(r.effects.some((e) => e.type === 'deal' && e.forPlayerId === 'A')).toBe(true);
  });

  it('keeps the same card on failure and blocks a second POMIŃ on it', () => {
    let s = setupGame({ skipThreshold: 2 });
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0).state;
    const voteId = s.vote!.id;
    // Both eligible voters disagree -> required 2, unreachable.
    let r = reduce(s, { type: 'skip:answer', actor: 'B', voteId, answer: 'disagree' }, 0);
    r = reduce(r.state, { type: 'skip:answer', actor: 'C', voteId, answer: 'disagree' }, 0);

    expect(r.state.failedSkipCards).toContain('G1');
    expect(r.state.card?.gameCardId).toBe('G1'); // keeps the card, must pass
    try {
      reduce(r.state, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0);
      expect.unreachable('should throw');
    } catch (e) {
      expect((e as EngineError).code).toBe('SKIP_DISABLED');
    }
  });

  it('fails a vote on timeout without burning the card', () => {
    let s = setupGame({ skipThreshold: 1 });
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 120_000).state;
    // Nobody answered; 20 s pass.
    const r = reduce(s, { type: 'advance' }, 120_000 + 20_000);
    expect(r.state.vote).toBeNull();
    expect(r.state.failedSkipCards).toContain('G1');
    expect(r.state.card?.gameCardId).toBe('G1');
    // PRZEKAŽ is still allowed (vote over).
    expect(() => reduce(r.state, { type: 'pass', actor: 'A', gameCardId: 'G1', to: 'B' }, 120_000 + 20_000)).not.toThrow();
  });

  it('disables PRZEKAŽ while a vote is open', () => {
    let s = setupGame();
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0).state;
    try {
      reduce(s, { type: 'pass', actor: 'A', gameCardId: 'G1', to: 'B' }, 0);
      expect.unreachable('should throw');
    } catch (e) {
      expect((e as EngineError).code).toBe('VOTE_IN_PROGRESS');
    }
  });

  it('cancels the vote on pause and allows requesting it again after resume', () => {
    let s = setupGame();
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 0).state;
    const paused = reduce(s, { type: 'pause', actor: 'A' }, 0);
    expect(paused.state.vote).toBeNull();
    expect(paused.state.status).toBe('paused');
    expect(paused.state.failedSkipCards).not.toContain('G1'); // not a failed vote
    let resumed = reduce(paused.state, { type: 'resume', actor: 'A' }, 0).state;
    resumed = deal(resumed, 'A');
    // Skipping is allowed again on the same card.
    expect(() =>
      reduce(resumed, { type: 'skip:request', actor: 'A', gameCardId: resumed.card!.gameCardId }, 0),
    ).not.toThrow();
  });
});

describe('disconnection and grace', () => {
  it('changes nothing when the active player reconnects within grace', () => {
    let s = setupGame();
    s = reduce(s, { type: 'disconnect', playerId: 'A' }, 1_000).state;
    expect(s.activeGraceDueAt).toBe(1_000 + 10_000);
    const r = reduce(s, { type: 'reconnect', playerId: 'A' }, 5_000);
    expect(r.state.activePlayerId).toBe('A');
    expect(r.state.card?.gameCardId).toBe('G1');
    expect(r.state.activeGraceDueAt).toBeNull();
    expect(r.effects.filter((e) => e.type === 'card-closed')).toHaveLength(0);
  });

  it('abandons the card after the grace expires and passes the turn on', () => {
    let s = setupGame();
    s = reduce(s, { type: 'disconnect', playerId: 'A' }, 1_000).state;
    // Inside grace nothing happens.
    let r = reduce(s, { type: 'advance' }, 5_000);
    expect(r.state.card?.gameCardId).toBe('G1');
    // After grace the card is abandoned and the next connected player is dealt.
    r = reduce(r.state, { type: 'advance' }, 11_000);
    const abandoned = r.effects.find((e) => e.type === 'card-closed' && e.outcome === 'abandoned');
    expect(abandoned).toBeDefined();
    expect(r.state.activePlayerId).toBe('B');
    expect(r.state.activeGraceDueAt).toBeNull();
  });

  it('cancels an open vote when the active player abandons', () => {
    let s = setupGame();
    s = reduce(s, { type: 'skip:request', actor: 'A', gameCardId: 'G1' }, 1_000).state;
    s = reduce(s, { type: 'disconnect', playerId: 'A' }, 1_100).state;
    const r = reduce(s, { type: 'advance' }, 1_100 + 10_000);
    expect(r.state.vote).toBeNull();
    expect(r.state.activePlayerId).toBe('B');
  });
});

describe('lifecycle', () => {
  it('marks the game exhausted and un-exhausts with repetition enabled', () => {
    const s = setupGame();
    const r = reduce(s, { type: 'exhaust' }, 0);
    expect(r.state.status).toBe('exhausted');
    const resumed = reduce(r.state, { type: 'enableRepetition' }, 0);
    expect(resumed.state.status).toBe('running');
    expect(resumed.effects.some((e) => e.type === 'deal')).toBe(true);
  });

  it('ends the game from any state', () => {
    const s = setupGame();
    const r = reduce(s, { type: 'end' }, 0);
    expect(r.state.status).toBe('ended');
    expect(r.state.activePlayerId).toBeNull();
    expect(r.state.card).toBeNull();
  });
});