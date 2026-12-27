/**
 * Game engine.
 *
 * A pure reducer `(state, command, now) → { state, effects }` with no I/O,
 * implementing the turn, pass, skip-vote and disconnection rules in
 * docs/architecture.md §5 (docs/implementation-plan.md, Phase 2).
 */

export * from './engine';

/** Minimum number of players required to start (architecture §5, assumed 2). */
export const MIN_PLAYERS = 2;

/** Tests whether a lobby has enough seated players to start. */
export function canStartGame(playerCount: number): boolean {
  return playerCount >= MIN_PLAYERS;
}