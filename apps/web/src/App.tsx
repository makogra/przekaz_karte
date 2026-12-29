import { useReducer, useState, useEffect } from 'react';
import type { ReactElement } from 'react';
import { GAME_NAME } from '@cardgame/shared';
import { reduceApp, initialState } from './state/app';
import { loadSession, saveSession, clearSession, type StoredSession } from './state/session';
import { JoinScreen } from './screens/JoinScreen';
import { Lobby } from './screens/Lobby';
import { GameScreen } from './screens/GameScreen';
import { AdminFlow } from './screens/AdminFlow';
import { useRoom } from './state/useRoom';

export function App(): ReactElement {
  // The admin panel is not linked from the player screens: open /#admin.
  const [mode, setMode] = useState<'player' | 'admin'>(() => (isAdminLink() ? 'admin' : 'player'));
  const [state, dispatch] = useReducer(reduceApp, initialState);
  const [session, setSession] = useState<StoredSession | null>(() => loadSession(readHashKey()));

  const room = useRoom(session?.token ?? '', session?.seatId ?? '');

  // Invite links look like `/#CODE`; prefill the join flow from the URL.
  useEffect(() => {
    const code = readHashKey();
    if (code && !isAdminLink()) dispatch({ type: 'code', code });
  }, []);

  // Adding #admin to an already open page does not reload it.
  useEffect(() => {
    const onHash = (): void => {
      if (isAdminLink()) setMode('admin');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function enter(next: StoredSession): void {
    saveSession(next);
    window.history.replaceState(null, '', `/#${encodeURIComponent(next.code)}`);
    setSession(next);
    setMode('player');
  }

  function leave(): void {
    clearSession();
    window.history.replaceState(null, '', '/');
    dispatch({ type: 'reset' });
    setSession(null);
  }

  useEffect(() => {
    if (room.rejected) leave();
  }, [room.rejected]);

  return (
    <main className="app">
      <h1 className="sr-only">{GAME_NAME}</h1>
      {mode === 'admin' ? (
        <AdminFlow
          onCreated={enter}
          onBack={() => {
            window.history.replaceState(null, '', '/');
            setMode('player');
          }}
        />
      ) : !session ? (
        <JoinScreen
          state={state}
          onCode={(code) => dispatch({ type: 'code', code })}
          onInfo={(name, hasPassword) => dispatch({ type: 'info', name, hasPassword })}
          onUsername={(username) => dispatch({ type: 'username', username })}
          onAvatar={(avatarKey) => dispatch({ type: 'avatar', avatarKey })}
          onJoined={enter}
          onError={(message) => dispatch({ type: 'error', message })}
        />
      ) : !room.state ? (
        <div className="card">
          <p>Łączenie…</p>
          <button className="btn btn--ghost" onClick={leave}>
            Wyjdź
          </button>
        </div>
      ) : room.state.status === 'lobby' ? (
        <Lobby room={room} />
      ) : (
        <GameScreen room={room} onLeave={leave} />
      )}
    </main>
  );
}

/** Case-insensitive: phone keyboards like to capitalise. */
function isAdminLink(): boolean {
  return readHashKey().toLowerCase() === 'admin';
}

function readHashKey(): string {
  return typeof window !== 'undefined' ? decodeURIComponent(window.location.hash.replace(/^#/, '').split('?')[0] ?? '') : '';
}
