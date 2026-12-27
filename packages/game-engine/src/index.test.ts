import { describe, expect, it } from 'vitest';
import { canStartGame, GameStatus, MIN_PLAYERS } from './index';

describe('canStartGame', () => {
  it('refuses to start below the minimum', () => {
    expect(canStartGame(0)).toBe(false);
    expect(canStartGame(MIN_PLAYERS - 1)).toBe(false);
  });

  it('allows starting at the minimum', () => {
    expect(canStartGame(MIN_PLAYERS)).toBe(true);
  });

  it('lists the recognised game statuses', () => {
    const statuses: GameStatus[] = ['lobby', 'running', 'paused', 'exhausted', 'ended'];
    expect(statuses).toHaveLength(5);
    expect(new Set(statuses).size).toBe(5);
  });
});