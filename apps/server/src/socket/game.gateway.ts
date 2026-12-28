import { Injectable } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { Command as EngineCommand } from '@cardgame/game-engine';
import { ERROR_TEXT, SOCKET_EVENT } from '@cardgame/shared';
import { GameService } from '../games/game.service';
import { RoomBroadcaster } from '../rooms/room.broadcast';

interface SocketPayload extends Record<string, unknown> {
  type: string;
}

@WebSocketGateway({
  namespace: '/rooms',
  cors: { origin: true, credentials: true },
  // Tuned for phone/mobile-data connections (Phase 6): tolerate brief signal
  // drops without the client being evicted. Total detection window is
  // pingInterval + pingTimeout (~80 s here; Socket.IO defaults are ~45 s).
  pingInterval: 25_000,
  pingTimeout: 55_000,
})
@Injectable()
export class GameGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  constructor(
    private readonly game: GameService,
    private readonly broadcaster: RoomBroadcaster,
  ) {}

  afterInit(server: Server): void {
    this.broadcaster.setServer(server);
  }

  async handleConnection(socket: Socket): Promise<void> {
    const token = socket.handshake.auth?.token as string | undefined;
    const seat = token ? await this.game.resolveSeat(token) : null;
    if (!seat) {
      socket.emit('error', { error: 'UNAUTHORIZED' });
      socket.disconnect(true);
      return;
    }
    socket.data['seatId'] = seat.seatId;
    socket.data['gameId'] = seat.gameId;
    socket.join(this.broadcaster.roomName(seat.gameId));
    await this.game.setConnected(seat.gameId, seat.seatId, true);
    const state = await this.game.getRoomState(seat.gameId);
    if (state) socket.emit(SOCKET_EVENT, state);
  }

  async handleDisconnect(socket: Socket): Promise<void> {
    const seatId = socket.data['seatId'] as string | undefined;
    const gameId = socket.data['gameId'] as string | undefined;
    // A refresh can open the new socket before the old one closes; the seat is
    // only disconnected once no socket of its own is left.
    const stillHere = [...socket.nsp.sockets.values()].some(
      (other) => other.id !== socket.id && other.data['seatId'] === seatId,
    );
    if (seatId && gameId && !stillHere) {
      await this.game.setConnected(gameId, seatId, false);
    }
  }

  @SubscribeMessage('command')
  async onCommand(
    @ConnectedSocket() socket: Socket,
    @MessageBody() payload: SocketPayload,
  ): Promise<void> {
    const gameId = socket.data['gameId'] as string;
    const seatId = socket.data['seatId'] as string;
    const reqId = payload['reqId'] as number | undefined;
    if (!gameId || !seatId) {
      socket.emit('command:error', { error: 'UNAUTHORIZED', reqId });
      return;
    }

    try {
      const result = await this.dispatch(gameId, seatId, payload);
      if ('error' in result && result.error) {
        socket.emit('command:error', { error: result.error, text: ERROR_TEXT[result.error], reqId });
      } else {
        socket.emit('command:ack', { ...(result.ack ?? { ok: true }), reqId });
      }
    } catch (e) {
      socket.emit('command:error', { error: 'INTERNAL', text: (e as Error).message, reqId });
    }
  }

  private async dispatch(
    gameId: string,
    seatId: string,
    payload: SocketPayload,
  ): Promise<{ ack?: Record<string, unknown>; error?: string }> {
    const type = String(payload.type ?? '');
    switch (type) {
      case 'invite:create': {
        const code = await this.game.createInvite(gameId, seatId);
        return { ack: { ok: true, code } };
      }
      case 'queue:reorder': {
        const ids = Array.isArray(payload['gamePlayerIds']) ? (payload['gamePlayerIds'] as string[]) : [];
        const res = await this.game.reorderQueue(gameId, seatId, ids);
        return res;
      }
      default: {
        const cmd = this.toEngineCommand(type, seatId, payload);
        if (cmd === null) return { error: 'UNKNOWN_COMMAND' };
        if (this.isAdminCommand(cmd) && !(await this.game.isSeatAdmin(gameId, seatId))) {
          return { error: 'NOT_ACTIVE' };
        }
        return this.game.handleCommand(gameId, cmd);
      }
    }
  }

  private toEngineCommand(type: string, actor: string, p: SocketPayload): EngineCommand | null {
    switch (type) {
      case 'turn:pass':
        return { type: 'pass', actor, gameCardId: String(p['gameCardId']), to: String(p['toGamePlayerId']) };
      case 'skip:request':
        return { type: 'skip:request', actor, gameCardId: String(p['gameCardId']) };
      case 'skip:answer':
        return {
          type: 'skip:answer',
          actor,
          voteId: String(p['voteId']),
          answer: p['answer'] as 'agree' | 'disagree' | 'dismiss',
        };
      case 'game:start':
        return { type: 'start', actor };
      case 'game:pause':
        return { type: 'pause', actor };
      case 'game:resume':
        return { type: 'resume', actor };
      case 'game:enableRepetition':
        return { type: 'enableRepetition' };
      case 'game:end':
        return { type: 'end' };
      default:
        return null;
    }
  }

  private isAdminCommand(cmd: EngineCommand): boolean {
    return (
      cmd.type === 'start' || cmd.type === 'pause' || cmd.type === 'resume' ||
      cmd.type === 'end' || cmd.type === 'enableRepetition'
    );
  }
}