import { describe, expect, it } from 'vitest';
import type { EngineState } from '@cardgame/game-engine';
import { buildRoomState, type RoomPlayerMeta } from './room.state';

function baseState(): EngineState {
  return {
    status: 'running',
    config: { skipThreshold: 1, voteTimeoutMs: 20000, graceMs: 10000, repetitionEnabled: false },
    players: {
      p1: { connected: true, disconnectedAt: null },
      p2: { connected: false, disconnectedAt: 1 },
    },
    queue: ['p1', 'p2'],
    activePlayerId: 'p1',
    card: { gameCardId: 'gc-1' },
    activeGraceDueAt: null,
    vote: null,
    failedSkipCards: [],
  };
}

const meta = new Map<string, RoomPlayerMeta>([
  ['p1', { name: 'Asia', avatar: 'a', isAdmin: true, connected: true, received: 2, skipped: 1 }],
  ['p2', { name: 'Bartek', avatar: 'b', isAdmin: false, connected: false, received: 0, skipped: 0 }],
]);

describe('buildRoomState', () => {
  it('maps players, card and canSkip', () => {
    const state = buildRoomState(
      baseState(),
      meta,
      { text: 'Pytanie?', category: 'Znajomi' },
      7,
    );
    expect(state.version).toBe(7);
    expect(state.status).toBe('running');
    expect(state.activePlayerId).toBe('p1');
    expect(state.players[0]).toMatchObject({ id: 'p1', name: 'Asia', isAdmin: true, connected: true, received: 2 });
    expect(state.players[1]).toMatchObject({ id: 'p2', connected: false });
    expect(state.card).toEqual({ gameCardId: 'gc-1', text: 'Pytanie?', category: 'Znajomi' });
    expect(state.canSkip).toBe(true);
  });

  it('exposes vote deadline and pending voters', () => {
    const s = baseState();
    s.vote = {
      id: 'v-1',
      cardId: 'gc-1',
      activePlayerId: 'p1',
      openedAt: 0,
      deadline: 5000,
      required: 1,
      eligible: ['p2'],
      answers: {},
    };
    const state = buildRoomState(s, meta, null, 1);
    expect(state.vote).toEqual({
      id: 'v-1',
      deadline: new Date(5000).toISOString(),
      pendingPlayerIds: ['p2'],
    });
  });

  it('disables skip while a vote is open or the card already failed', () => {
    const withVote = baseState();
    withVote.vote = {
      id: 'v-1', cardId: 'gc-1', activePlayerId: 'p1', openedAt: 0,
      deadline: 5000, required: 1, eligible: ['p2'], answers: { p2: 'agree' },
    };
    expect(buildRoomState(withVote, meta, null, 1).canSkip).toBe(false);

    const failed = baseState();
    failed.failedSkipCards = ['gc-1'];
    expect(buildRoomState(failed, meta, null, 1).canSkip).toBe(false);
  });
});