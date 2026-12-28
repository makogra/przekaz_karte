import { io, type Socket } from 'socket.io-client';
import type { RoomState } from '@cardgame/shared';

export type CommandType =
  | 'turn:pass'
  | 'skip:request'
  | 'skip:answer'
  | 'invite:create'
  | 'game:start'
  | 'game:pause'
  | 'game:resume'
  | 'game:end'
  | 'queue:reorder'
  | 'game:enableRepetition';

type CommandPayload =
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

export interface Ack {
  ok?: boolean;
  error?: string;
  text?: string;
  code?: string;
  reqId?: number;
}

/**
 * Thin wrapper around the Socket.IO client. Connects to the /rooms namespace,
 * authenticates with the session token handed back by http join, and exposes
 * room snapshots and a typed `send` helper with ack/error callbacks.
 */
export class RoomSocket {
  private socket: Socket;
  private state: RoomState | null = null;
  private stateListeners = new Set<(s: RoomState) => void>();
  private commandResolvers = new Map<number, (a: Ack) => void>();
  private nextReqId = 1;

  constructor(token: string) {
    const url = isBrowser() ? undefined : 'http://127.0.0.1:3000';
    this.socket = url
      ? io(`${url}/rooms`, { auth: { token }, transports: ['websocket'] })
      : io('/rooms', { auth: { token }, transports: ['websocket'] });
    this.socket.on('connect', () => this.notify('connect'));
    this.socket.on('disconnect', () => this.notify('disconnect'));
    this.socket.on('room:state', (s: RoomState) => {
      this.state = s;
      for (const l of this.stateListeners) l(s);
    });
    this.socket.on('command:ack', (a: Ack) => this.resolve(a));
    this.socket.on('command:error', (a: Ack) => this.resolve(a));
  }

  onState(listener: (s: RoomState) => void): () => void {
    this.stateListeners.add(listener);
    if (this.state) listener(this.state);
    return () => this.stateListeners.delete(listener);
  }

  /** The server no longer recognises this session (game data gone or seat reclaimed). */
  onRejected(listener: () => void): void {
    this.socket.on('error', (e: { error?: string }) => {
      if (e?.error === 'UNAUTHORIZED') listener();
    });
  }

  onConnectChange(listener: (connected: boolean) => void): () => void {
    this.connListeners.add(listener);
    return () => this.connListeners.delete(listener);
  }

  get current(): RoomState | null {
    return this.state;
  }

  send(payload: CommandPayload): Promise<Ack> {
    const reqId = this.nextReqId++;
    const withReqId = { ...payload, reqId } as CommandPayload & { reqId: number };
    return new Promise<Ack>((resolve) => {
      this.commandResolvers.set(reqId, resolve);
      this.socket.emit('command', withReqId);
    });
  }

  disconnect(): void {
    this.socket.disconnect();
  }

  private connListeners = new Set<(connected: boolean) => void>();

  private notify(kind: 'connect' | 'disconnect'): void {
    const connected = kind === 'connect';
    for (const l of this.connListeners) l(connected);
  }

  private resolve(ack: Ack): void {
    const reqId = ack.reqId;
    if (reqId === undefined) {
      // Older/no-reqId reply: resolve everything and clear.
      for (const r of this.commandResolvers.values()) r(ack);
      this.commandResolvers.clear();
      return;
    }
    const resolve = this.commandResolvers.get(reqId);
    if (resolve) {
      this.commandResolvers.delete(reqId);
      resolve(ack);
    }
  }
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.location !== 'undefined';
}