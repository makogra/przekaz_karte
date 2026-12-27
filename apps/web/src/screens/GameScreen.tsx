import { useState } from 'react';
import type { ReactElement } from 'react';
import type { RoomState } from '@cardgame/shared';
import type { UseRoom } from '../state/useRoom';
import { Avatar } from '../components/Avatar';
import { AdminControls } from '../components/AdminControls';
import { useWakeLock } from '../components/useWakeLock';
import { SettingsPopup } from './SettingsPopup';

interface Props {
  room: UseRoom;
}

/**
 * The in-game screen: shows the current card, who is active, the recipient
 * selector (PRZEKAŻ) and the skip popup (POMIŃ). Every visible label is Polish.
 */
export function GameScreen({ room }: Props): ReactElement {
  const [settings, setSettings] = useState(false);
  useWakeLock(true);
  const st = room.state;
  if (!st) return <div className="card">Łączenie…</div>;

  const me = st.players.filter((pl) => pl.id === room.playerId)[0];
  const isActive = st.activePlayerId === room.playerId;
  const voters = activeOtherPlayers(st, me?.id);

  return (
    <div className="game">
      <header className="game__status">
        <span>{statusText(st.status)}</span>
        <span className="actions">
          {!room.connected && <span className="pill warn">Reconnecting…</span>}
          <button className="btn" onClick={() => setSettings(true)}>
            Zaproś
          </button>
        </span>
      </header>

      {st.card ? (
        <div className="card card--big">
          <div className="card__category">{st.card.category}</div>
          <div className="card__text">{st.card.text}</div>
        </div>
      ) : (
        <div className="card">Karta…</div>
      )}

      {st.activePlayerId && (
        <div className="active">
          <Avatar avatar={activePlayer(st)?.avatar ?? 'a'} size="s" />
          <span>
            {isActive ? 'Twoja kolej!' : `Kolej: ${activePlayer(st)?.name ?? '?'}`}
          </span>
        </div>
      )}

      {st.vote && (
        <SkipPopup room={room} />
      )}

      {isActive && !st.vote && st.card && st.canSkip && (
        <div className="actions">
          <PlayerPicker room={room} st={st} />
          {voters.length > 0 && (
            <button
              className="btn"
              onClick={() => void room.send('skip:request', { gameCardId: st.card!.gameCardId })}
            >
              POMIŃ
            </button>
          )}
        </div>
      )}

      <AdminControls room={room} />

      {/* Ranking / who has received cards */}
      <section className="ranking">
        <h3>Kolejka</h3>
        <ul>
          {st.players.map((pl) => (
            <li key={pl.id} className={pl.id === st.activePlayerId ? 'on-turn' : ''}>
              <Avatar avatar={pl.avatar} size="s" />
              <span>{pl.name}</span>
              <span className="muted">{pl.connected ? '' : 'offline'}</span>
            </li>
          ))}
        </ul>
      </section>

      {st.status === 'exhausted' && <ExhaustionRoom room={room} />}
      {settings && <SettingsPopup room={room} onClose={() => setSettings(false)} />}
    </div>
  );
}

/** Shown when the card pool runs out: the admin chooses, everyone waits. */
function ExhaustionRoom({ room }: { room: UseRoom }): ReactElement {
  const st = room.state;
  if (!st) return <></>;
  const me = st.players.find((p) => p.id === room.playerId);
  const isAdmin = me?.isAdmin === true;
  return (
    <div className="popup">
      <div className="popup__panel">
        <h2>Brakuje kart</h2>
        <p>Pula kart się wyczerpała.</p>
        {isAdmin ? (
          <div className="actions">
            <button
              className="btn btn--primary"
              onClick={() => void room.send('game:enableRepetition', {})}
            >
              Powtórz karty
            </button>
            <button className="btn" onClick={() => void room.send('game:end', {})}>
              Zakończ grę
            </button>
          </div>
        ) : (
          <p className="muted">Administrator zdecyduje, co dalej.</p>
        )}
      </div>
    </div>
  );
}

function PlayerPicker({ room, st }: { room: UseRoom; st: RoomState }): ReactElement {
  const [target, setTarget] = useState<string | null>(null);
  const others = st.players.filter((p) => p.id !== st.activePlayerId);
  return (
    <div className="picker">
      <select value={target ?? ''} onChange={(e) => setTarget(e.currentTarget.value || null)} aria-label="Komu przekazać kartę">
        <option value="">Komu przekazać?</option>
        {others.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <button
        className="btn btn--primary"
        disabled={!target || !!target === false}
        onClick={() => target && void room.send('turn:pass', { gameCardId: st.card!.gameCardId, toGamePlayerId: target })}
      >
        PRZEKAŻ
      </button>
    </div>
  );
}

function SkipPopup({ room }: { room: UseRoom }): ReactElement {
  const v = room.state!.vote!;
  return (
    <div className="popup">
      <p>Czy pominąć tę kartę?</p>
      <div className="actions">
        <button className="btn" onClick={() => void room.send('skip:answer', { voteId: v.id, answer: 'agree' })}>
          Tak
        </button>
        <button className="btn" onClick={() => void room.send('skip:answer', { voteId: v.id, answer: 'disagree' })}>
          Nie
        </button>
        <button className="btn btn--ghost" onClick={() => void room.send('skip:answer', { voteId: v.id, answer: 'dismiss' })}>
          Później
        </button>
      </div>
    </div>
  );
}

function activePlayer(st: RoomState) {
  return st.players.find((p) => p.id === st.activePlayerId);
}

function activeOtherPlayers(st: RoomState, myId: string | undefined) {
  return st.players.filter((p) => p.id !== st.activePlayerId && p.id !== myId && p.connected);
}

function statusText(status: RoomState['status']): string {
  switch (status) {
    case 'lobby':
      return 'Lobby';
    case 'running':
      return 'Gra trwa';
    case 'paused':
      return 'Gra wstrzymana';
    case 'exhausted':
      return 'Koniec kart';
    case 'ended':
      return 'Koniec gry';
    default:
      return status;
  }
}