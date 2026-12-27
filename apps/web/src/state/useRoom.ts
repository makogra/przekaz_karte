import { useEffect, useRef, useState, useCallback } from 'react';
import type { RoomState } from '@cardgame/shared';
import type { Ack, CommandType } from '../net/socket';

export interface UseRoom {
  state: RoomState | null;
  connected: boolean;
  playerId: string | null;
  error: string | null;
  send: (type: CommandType, payload?: Record<string, unknown>) => Promise<Ack>;
}

interface SocketHandle {
  onState(l: (s: RoomState) => void): () => void;
  send(p: unknown): Promise<Ack>;
  disconnect(): void;
}

export function useRoom(token: string, mySeatId: string): UseRoom {
  const [state, setState] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playerId] = useState<string | null>(mySeatId || null);
  // Refs the `send` callback can reach even though the socket is created async.
  const socketRef = useRef<SocketHandle | null>(null);

  useEffect(() => {
    let disposed = false;
    let off: (() => void) | null = null;
    let offConn: (() => void) | null = null;

    import('../net/socket').then(({ RoomSocket }) => {
      if (disposed) return;
      const socket = new RoomSocket(token);
      socketRef.current = socket;
      off = socket.onState((s) => {
        setState(s);
      });
      offConn = socket.onConnectChange((connected) => setConnected(connected));
    });

    return () => {
      disposed = true;
      off?.();
      offConn?.();
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  const send = useCallback(
    async (type: CommandType, payload: Record<string, unknown> = {}): Promise<Ack> => {
      const socket = socketRef.current;
      if (!socket) return { ok: true };
      const ack = await socket.send({ type, ...payload });
      if (ack.error) setError(ack.text ?? ack.error);
      return ack;
    },
    [],
  );

  return { state, connected, playerId, error, send };
}