import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';
import type { RoomState } from '@cardgame/shared';
import { SOCKET_EVENT } from '@cardgame/shared';

/**
 * Holds the Socket.IO server and emits `room:state` snapshots to a game's room,
 * so the game service can broadcast after a command commits.
 */
@Injectable()
export class RoomBroadcaster {
  private io: Server | null = null;
  private versions = new Map<string, number>();

  setServer(io: Server): void {
    this.io = io;
  }

  roomName(gameId: string): string {
    return `room:${gameId}`;
  }

  nextVersion(gameId: string): number {
    const next = (this.versions.get(gameId) ?? 0) + 1;
    this.versions.set(gameId, next);
    return next;
  }

  emitRoom(gameId: string, state: RoomState): RoomState {
    this.io?.to(this.roomName(gameId)).emit(SOCKET_EVENT, state);
    return state;
  }
}