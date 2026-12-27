/**
 * Game engine entry point.
 *
 * Phase 0 ships only the skeleton. The pure `(state, command, now) → (new
 * state, effects) | error` engine described in docs/architecture.md §3 is
 * implemented in Phase 2. The constants and helpers here are a seam the
 * phase-2 engine builds on, so the package already installs and lints.
 */

/** Minimum number of players required to start (architecture §5, assumed 2). */
export const MIN_PLAYERS = 2;

/** Game statuses allowed by the server (architecture §4). */
export type GameStatus = 'lobby' | 'running' | 'paused' | 'exhausted' | 'ended';

/** Tests whether a lobby has enough seated players to start. */
export function canStartGame(playerCount: number): boolean {
  return playerCount >= MIN_PLAYERS;
}