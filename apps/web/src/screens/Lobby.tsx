import type { ReactElement } from 'react';
import type { UseRoom } from '../state/useRoom';
import { Avatar } from '../components/Avatar';

interface Props {
  room: UseRoom;
}

/**
 * Lobby (Phase 4): the player list in queue order and, for the admin, the Start
 * button. Admin-only management (pause/end/reorder, invites) is Phase 5.
 */
export function Lobby({ room }: Props): ReactElement {
  const st = room.state;
  if (!st) return <div className="card">Łączenie…</div>;
  const me = st.players.find((p) => p.id === room.playerId);
  const isAdmin = me?.isAdmin === true;

  return (
    <div className="lobby">
      <h1>Lobby</h1>
      <ul className="queue">
        {st.players.map((pl, i) => (
          <li key={pl.id} className="queue__item">
            <span className="queue__pos">{i + 1}</span>
            <Avatar avatar={pl.avatar} size="m" />
            <span className="queue__name">{pl.name}</span>
            {pl.id === room.playerId && <span className="pill">Ty</span>}
            {!pl.connected && <span className="pill warn">offline</span>}
          </li>
        ))}
      </ul>
      <p className="muted">
        {st.players.length} {st.players.length === 1 ? 'gracz' : 'graczy'} w grze.
      </p>
      {isAdmin && st.status === 'lobby' && (
        <button className="btn btn--primary" onClick={() => void room.send('game:start')}>
          Zacznij grę
        </button>
      )}
      {room.error && <p className="error">{room.error}</p>}
    </div>
  );
}