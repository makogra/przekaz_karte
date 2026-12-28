import { useEffect, useRef, useState, useCallback } from 'react';
import type { RoomState } from '@cardgame/shared';
import type { Ack, CommandType } from '../net/socket';

export interface UseRoom {
  state: RoomState | null;
  connected: boolean;
  playerId: string | null;
  error: string | null;
  /** True once the server has refused the session token. */
  rejected?: boolean;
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
  const [rejected, setRejected] = useState(false);
  const playerId = mySeatId || null;
  // Refs the `send` callback can reach even though the socket is created async.
  const socketRef = useRef<SocketHandle | null>(null);

  useEffect(() => {
    setState(null);
    setRejected(false);
    setError(null);
    if (!token) return;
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
      socket.onRejected(() => setRejected(true));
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
      setError(ack.error ? (ack.text ?? ack.error) : null);
      return ack;
    },
    [],
  );

  return { state, connected, playerId, error, rejected, send };
}