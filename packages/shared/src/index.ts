/**
 * Shared package: types and Zod schemas used by the server, the client and the
 * card import tooling so they cannot drift apart.
 */
import { z } from 'zod';

/** The display name of the game, used across screens. */
export const GAME_NAME = 'Podaj kartę';

/** Version of the shared contract. Bump when client and server must re-match. */
export const PROTOCOL_VERSION = 1;

/**
 * A single line in a category card file (docs/database.md §"Card files").
 * Only `id` and `text` are assumed for the first version.
 */
export const CardFileSchema = z
  .object({
    id: z.string().min(1),
    text: z.string().trim().min(1),
  })
  .strict();

export type CardFile = z.infer<typeof CardFileSchema>;

/** A whole category card file: an array of cards (the file name is the category). */
export const CategoryCardsSchema = z.array(CardFileSchema);

export type CategoryCards = z.infer<typeof CategoryCardsSchema>;

/** A sorted, unique list of external card ids used to reject duplicates. */
export function uniqueExternalIds(cards: CategoryCards): string[] {
  return [...new Set(cards.map((c) => c.id))];
}

/* ---- Protocol (docs/architecture.md §7) ---- */

export type RoomStatus = 'lobby' | 'running' | 'paused' | 'exhausted' | 'ended';

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: string;
  connected: boolean;
  isAdmin: boolean;
  received: number;
  skipped: number;
}

export interface RoomCard {
  gameCardId: string;
  text: string;
  category: string;
}

export interface RoomVote {
  id: string;
  /** ISO timestamp; client can show a countdown. */
  deadline: string;
  pendingPlayerIds: string[];
}

/** Full room snapshot, sent as the single `room:state` event. */
export interface RoomState {
  version: number;
  status: RoomStatus;
  players: RoomPlayer[];
  activePlayerId: string | null;
  card: RoomCard | null;
  vote: RoomVote | null;
  canSkip: boolean;
}

export const SOCKET_EVENT = 'room:state' as const;

/** Player->server socket commands (each answered with success or an error code). */
export type SocketCommand =
  | { type: 'turn:pass'; gameCardId: string; toGamePlayerId: string }
  | { type: 'skip:request'; gameCardId: string }
  | { type: 'skip:answer'; voteId: string; answer: 'agree' | 'disagree' | 'dismiss' }
  | { type: 'invite:create' }
  | { type: 'game:start' }
  | { type: 'game:pause' }
  | { type: 'game:resume' }
  | { type: 'game:end' }
  | { type: 'queue:reorder'; gamePlayerIds: string[] }
  | { type: 'game:enableRepetition' };

/** Polish labels for the engine error codes, so the client never invents text. */
export const ERROR_TEXT: Record<string, string> = {
  NOT_RUNNING: 'Gra nie jest uruchomiona.',
  NOT_ACTIVE: 'To nie Twoja kolej.',
  ACTOR_UNKNOWN: 'Nieznany gracz.',
  CARD_MISMATCH: 'Karta nieaktualna — odśwież.',
  PASS_TO_SELF: 'Nie można przekazać karty samemu sobie.',
  UNKNOWN_RECIPIENT: 'Nieznany odbiorca.',
  VOTE_IN_PROGRESS: 'Trwa głosowanie pominięcia.',
  NO_ELIGIBLE_VOTERS: 'Brak innych graczy do głosowania.',
  SKIP_ALREADY_PENDING: 'Głosowanie już trwa.',
  SKIP_DISABLED: 'Na tej karcie nie można już głosować pominięcia.',
  VOTE_UNKNOWN: 'Nieznane głosowanie.',
  ALREADY_ANSWERED: 'Już odpowiedziano.',
  NOT_VOTER: 'Nie masz prawa głosu w tym głosowaniu.',
  MIN_PLAYERS: 'Potrzebnych jest co najmniej dwóch graczy.',
  ALREADY_STARTED: 'Gra już się rozpoczęła.',
  UNKNOWN_PLAYER: 'Nieznany gracz.',
};