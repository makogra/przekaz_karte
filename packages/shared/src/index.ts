/**
 * Shared package: types and (from later phases) Zod schemas that are used
 * by both the server and the client so they cannot drift apart.
 */

/** The display name of the game, used across screens. */
export const GAME_NAME = 'Podaj kartę';

/** Version of the shared contract. Bump when client and server must re-match. */
export const PROTOCOL_VERSION = 1;