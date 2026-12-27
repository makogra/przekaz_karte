import { useReducer } from 'react';
import type { ReactElement } from 'react';
import { reduceAdmin, initialAdminState, type AdminSession, type AdminState } from '../state/admin';
import { AdminLogin } from './AdminLogin';
import { AdminCreate } from './AdminCreate';
import { Lobby } from './Lobby';
import { GameScreen } from './GameScreen';
import { useRoom } from '../state/useRoom';

interface Props {
  onBack: () => void;
}

/**
 * Phase 5 admin path: log in, create a game, then drive it as the admin seat in
 * the room (lobby controls, pause/resume/end, exhaustion choice, invite popup).
 */
export function AdminFlow({ onBack }: Props): ReactElement {
  const [state, dispatch] = useReducer(reduceAdmin, initialAdminState);
  const session = state.session;

  return (
    <div className="app__inner">
      {state.screen === 'login' && (
        <AdminLogin
          username={state.username}
          error={state.error}
          onUser={(username) => dispatch({ type: 'field', field: 'username', value: username })}
          onLoggedIn={() => dispatch({ type: 'loggedIn' })}
          onError={(message) => dispatch({ type: 'error', message })}
          onCancel={onBack}
        />
      )}

      {state.screen === 'create' && (
        <AdminCreate
          onCreated={(s) => dispatch({ type: 'created', session: s })}
          onError={(message) => dispatch({ type: 'error', message })}
          onLogout={() => dispatch({ type: 'logout' })}
        />
      )}

      {state.screen === 'room' && session && (
        <AdminRoom session={session} onLeave={() => dispatch({ type: 'logout' })} />
      )}
    </div>
  );
}

function AdminRoom({ session, onLeave }: { session: AdminSession; onLeave: () => void }): ReactElement {
  const room = useRoom(session.token, session.seatId);
  const st = room.state;

  if (!st) return <div className="card">Łączenie…</div>;

  return (
    <>
      <header className="game__status app__admin-bar">
        <span className="muted">Admin</span>
        <button className="btn btn--ghost" onClick={onLeave}>
          Wyjdź
        </button>
      </header>
      {st.status === 'lobby' ? <Lobby room={room} /> : <GameScreen room={room} />}
    </>
  );
}

/** Re-exported so App can reference the stored session shape if needed. */
export type { AdminState };