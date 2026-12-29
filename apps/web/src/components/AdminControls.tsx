import type { ReactElement } from 'react';
import type { UseRoom } from '../state/useRoom';

interface Props {
  room: UseRoom;
}

/**
 * In-game / lobby manage bar for the admin (Phase 5): pause/resume and end.
 * The start action lives on the lobby screen; exhaustion has its own overlay.
 */
export function AdminControls({ room }: Props): ReactElement {
  const st = room.state;
  if (!st) return <></>;
  const me = st.players.find((p) => p.id === room.playerId);
  if (me?.isAdmin !== true) return <></>;

  return (
    <div className="actions admin-controls">
      {st.status === 'running' && (
        <button className="btn btn--icon" onClick={() => void room.send('game:pause')} aria-label="Wstrzymaj grę">
          <i className="fa-regular fa-circle-pause" style={{ color: 'rgb(255, 255, 255)' }} />
        </button>
      )}
      {st.status === 'paused' && (
        <button className="btn btn--icon" onClick={() => void room.send('game:resume')} aria-label="Wznów grę">
          <i className="fa-regular fa-circle-play" style={{ color: 'rgb(255, 255, 255)' }} />
        </button>
      )}
      {st.status !== 'lobby' && (
        <button className="btn btn--ghost btn--icon" onClick={() => void room.send('game:end')} aria-label="Zakończ grę">
          <i className="fa-regular fa-circle-stop" style={{ color: 'rgb(255, 255, 255)' }} />
        </button>
      )}
    </div>
  );
}