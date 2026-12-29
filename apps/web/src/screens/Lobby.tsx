import { useState } from 'react';
import type { ReactElement } from 'react';
import type { UseRoom } from '../state/useRoom';
import { Avatar } from '../components/Avatar';
import { AdminControls } from '../components/AdminControls';
import { SettingsPopup } from './SettingsPopup';

interface Props {
  room: UseRoom;
}

/**
 * Lobby (Phases 4–5): the player list in queue order, admin Start + queue
 * reorder while waiting, and an invite (settings) popup open to everyone.
 */
export function Lobby({ room }: Props): ReactElement {
  const [settings, setSettings] = useState(false);
  const st = room.state;
  if (!st) return <div className="card">Łączenie…</div>;
  const me = st.players.find((p) => p.id === room.playerId);
  const isAdmin = me?.isAdmin === true;
  const players = st.players;

  function move(playerId: string, dir: -1 | 1): void {
    const ids = players.map((p) => p.id);
    const idx = ids.indexOf(playerId);
    const swap = idx + dir;
    if (idx < 0 || swap < 0 || swap >= ids.length) return;
    ids[idx] = ids[swap]!;
    ids[swap] = playerId;
    void room.send('queue:reorder', { gamePlayerIds: ids });
  }

  return (
    <div className="lobby">
      <header className="game__status">
        <h1>Lobby</h1>
        <button className="btn btn--icon" onClick={() => setSettings(true)} aria-label="Zaproś znajomych">
          <i className="fa-solid fa-user-plus" style={{ color: 'rgb(255, 255, 255)' }} />
        </button>
      </header>

      <ul className="queue">
        {st.players.map((pl, i) => (
          <li key={pl.id} className="queue__item">
            <span className="queue__pos">{i + 1}</span>
            <Avatar avatar={pl.avatar} size="m" />
            <span className="queue__name">{pl.name}</span>
            {pl.id === room.playerId && <span className="pill">Ty</span>}
            {!pl.connected && <span className="pill warn">offline</span>}
            {isAdmin && (
              <span className="queue__move">
                <button aria-label="wyżej" disabled={i === 0} onClick={() => move(pl.id, -1)}>
                  ↑
                </button>
                <button aria-label="niżej" disabled={i === st.players.length - 1} onClick={() => move(pl.id, 1)}>
                  ↓
                </button>
              </span>
            )}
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

      <AdminControls room={room} />
      {room.error && <p className="error">{room.error}</p>}
      {settings && <SettingsPopup room={room} onClose={() => setSettings(false)} />}
    </div>
  );
}