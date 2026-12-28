import { useReducer } from 'react';
import type { ReactElement } from 'react';
import { reduceAdmin, initialAdminState } from '../state/admin';
import type { StoredSession } from '../state/session';
import { AdminLogin } from './AdminLogin';
import { AdminCreate } from './AdminCreate';

interface Props {
  onBack: () => void;
  /** Hands the admin's seat to the app, which stores it like any player's. */
  onCreated: (session: StoredSession) => void;
}

/**
 * Phase 5 admin path: log in and create a game. The admin then plays in the
 * normal room screens, which show the admin controls for their seat.
 */
export function AdminFlow({ onBack, onCreated }: Props): ReactElement {
  const [state, dispatch] = useReducer(reduceAdmin, initialAdminState);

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
          onCreated={(s) => onCreated({ token: s.token, seatId: s.seatId, code: s.code })}
          onError={(message) => dispatch({ type: 'error', message })}
          onLogout={() => dispatch({ type: 'logout' })}
        />
      )}

    </div>
  );
}
