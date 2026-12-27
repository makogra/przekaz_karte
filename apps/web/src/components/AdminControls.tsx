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
        <button className="btn" onClick={() => void room.send('game:pause')}>
          Wstrzymaj
        </button>
      )}
      {st.status === 'paused' && (
        <button className="btn" onClick={() => void room.send('game:resume')}>
          Wznów
        </button>
      )}
      {st.status !== 'lobby' && (
        <button className="btn btn--ghost" onClick={() => void room.send('game:end')}>
          Zakończ grę
        </button>
      )}
    </div>
  );
}