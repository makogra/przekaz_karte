import type { EngineState } from '@cardgame/game-engine';
import type { RoomCard, RoomPlayer, RoomState } from '@cardgame/shared';

export interface RoomPlayerMeta {
  name: string;
  avatar: string;
  isAdmin: boolean;
  connected: boolean;
  received: number;
  skipped: number;
}

/**
 * Build the full `room:state` snapshot from engine state plus the display
 * metadata and counts the server keeps for the room. Pure function.
 */
export function buildRoomState(
  engine: EngineState,
  meta: Map<string, RoomPlayerMeta>,
  cardText: { text: string; category: string } | null,
  version: number,
): RoomState {
  const players: RoomPlayer[] = engine.queue.map((seatId) => {
    const m = meta.get(seatId);
    return {
      id: seatId,
      name: m?.name ?? '?',
      avatar: m?.avatar ?? 'a',
      connected: engine.players[seatId]?.connected ?? true,
      isAdmin: m?.isAdmin ?? false,
      received: m?.received ?? 0,
      skipped: m?.skipped ?? 0,
    };
  });

  const card: RoomCard | null = engine.card && cardText
    ? { gameCardId: engine.card.gameCardId, text: cardText.text, category: cardText.category }
    : null;

  const canSkip =
    engine.status === 'running' &&
    !!engine.card &&
    !engine.vote &&
    !engine.failedSkipCards.includes(engine.card.gameCardId);

  let vote: RoomState['vote'] = null;
  if (engine.vote) {
    vote = {
      id: engine.vote.id,
      deadline: new Date(engine.vote.deadline).toISOString(),
      pendingPlayerIds: engine.vote.eligible.filter((id) => engine.vote!.answers[id] === undefined),
    };
  }

  return {
    version,
    status: engine.status,
    players,
    activePlayerId: engine.activePlayerId,
    card,
    vote,
    canSkip,
  };
}