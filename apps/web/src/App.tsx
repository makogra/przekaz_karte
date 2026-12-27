import { useReducer, useState, useEffect } from 'react';
import type { ReactElement } from 'react';
import { GAME_NAME } from '@cardgame/shared';
import { reduceApp, initialState, type AppState } from './state/app';
import { JoinScreen } from './screens/JoinScreen';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './screens/GameScreen';
import { useRoom } from './state/useRoom';

export function App(): ReactElement {
  const [state, dispatch] = useReducer(reduceApp, initialState);
  const [restored] = useState(() => readStoredJoin());

  const token = restored?.token ?? state.token;
  const seatId = restored?.seatId ?? '';

  const room = useRoom(token ?? '', seatId);

  // Invite links look like `/#CODE`; prefill the join flow from the URL.
  useEffect(() => {
    const code = readHashCode();
    if (code) dispatch({ type: 'code', code });
  }, []);

  useEffect(() => {
    if (room.state?.status) {
      dispatch({ type: 'roomStatus', status: room.state.status });
    }
  }, [room.state?.status]);

  const screen = liveScreen(state);

  return (
    <main className="app">
      <h1 className="sr-only">{GAME_NAME}</h1>
      {screen === 'lobby' ? (
        <Lobby room={room} />
      ) : screen === 'game' ? (
        <GameScreen room={room} />
      ) : (
        <JoinScreen
          state={state}
          onCode={(code) => dispatch({ type: 'code', code })}
          onInfo={(name, hasPassword) => dispatch({ type: 'info', name, hasPassword })}
          onUsername={(username) => dispatch({ type: 'username', username })}
          onAvatar={(avatarKey) => dispatch({ type: 'avatar', avatarKey })}
          onJoined={(token) => dispatch({ type: 'joined', token })}
          onError={(message) => dispatch({ type: 'error', message })}
        />
      )}
    </main>
  );
}

function readStoredJoin(): { token: string; seatId: string } | null {
  try {
    const raw = sessionStorage.getItem('card_join');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; seatId?: string };
    return parsed.token && parsed.seatId ? { token: parsed.token, seatId: parsed.seatId } : null;
  } catch {
    return null;
  }
}

function readHashCode(): string {
  return typeof window !== 'undefined' ? decodeURIComponent(window.location.hash.replace(/^#/, '').split('?')[0] ?? '') : '';
}

function liveScreen(state: AppState): AppState['screen'] {
  if (state.token || state.screen === 'session') {
    if (state.roomStatus === 'lobby') return 'lobby';
    if (state.roomStatus) return 'game';
    return 'session';
  }
  return state.screen;
}