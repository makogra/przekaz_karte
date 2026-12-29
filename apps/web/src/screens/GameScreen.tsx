import { useState } from 'react';
import type { ReactElement } from 'react';
import type { RoomState } from '@cardgame/shared';
import type { UseRoom } from '../state/useRoom';
import { Avatar } from '../components/Avatar';
import { useWakeLock } from '../components/useWakeLock';
import { Popup } from '../components/Popup';
import { SettingsPopup } from './SettingsPopup';

interface Props {
  room: UseRoom;
  onLeave?: () => void;
}

/**
 * The in-game screen: shows the current card, who is active, the recipient
 * selector (PRZEKAŻ) and the skip popup (POMIŃ). Every visible label is Polish.
 */
export function GameScreen({ room, onLeave }: Props): ReactElement {
  const [settings, setSettings] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [queue, setQueue] = useState(false);
  useWakeLock(true);
  const st = room.state;
  if (!st) return <div className="card">Łączenie…</div>;

  const me = st.players.filter((pl) => pl.id === room.playerId)[0];
  const isActive = st.activePlayerId === room.playerId;
  const isAdmin = me?.isAdmin === true;
  const voters = activeOtherPlayers(st, me?.id);

  return (
    <div className="game">
      {st.status === 'paused' && <div className="paused-banner">Gra wstrzymana</div>}
      <header className="game__status">
        <div className="topbar">
          <button className="btn btn--icon" onClick={() => setQueue(true)} aria-label="Kolejka">
            <i className="fa-solid fa-list-ol" style={{ color: 'rgb(255, 255, 255)' }} />
          </button>

          {isAdmin && st.status === 'running' && (
            <button className="btn btn--icon" onClick={() => void room.send('game:pause')} aria-label="Wstrzymaj grę">
              <i className="fa-regular fa-circle-pause" style={{ color: 'rgb(255, 255, 255)' }} />
            </button>
          )}
          {isAdmin && st.status === 'paused' && (
            <button className="btn btn--icon" onClick={() => void room.send('game:resume')} aria-label="Wznów grę">
              <i className="fa-regular fa-circle-play" style={{ color: 'rgb(255, 255, 255)' }} />
            </button>
          )}

          <button className="btn btn--icon ranking-btn" onClick={() => setRanking(true)} aria-label="Ranking">
            <i className="fa-solid fa-trophy" style={{ color: 'rgb(255, 255, 255)' }} />
            {/* <span className="card-count">{me?.received ?? 0}</span> */}
          </button>

          {isAdmin && st.status !== 'lobby' && (
            <button className="btn btn--icon end-btn" onClick={() => void room.send('game:end')} aria-label="Zakończ grę">
              <i className="fa-solid fa-circle-stop" style={{ color: 'rgb(255, 255, 255)' }} />
            </button>
          )}

          <button className="btn btn--icon" onClick={() => setSettings(true)} aria-label="Zaproś znajomych">
            <i className="fa-solid fa-user-plus" style={{ color: 'rgb(255, 255, 255)' }} />
          </button>
        </div>
        {!room.connected && <span className="pill warn">Łączenie ponowne…</span>}
      </header>

      {st.card ? (
        <div className="card card--big">
          <CardHeading
            isActive={isActive}
            activeName={activePlayer(st)?.name ?? '?'}
            activeAvatar={activePlayer(st)?.avatar ?? 'a'}
            text={st.card.text}
          />
        </div>
      ) : (
        <div className="card">Karta…</div>
      )}

      {st.vote && room.playerId && st.vote.pendingPlayerIds.includes(room.playerId) ? (
        <SkipPopup room={room} />
      ) : (
        st.vote && <p className="muted">Trwa głosowanie nad pominięciem…</p>
      )}

      {st.status === 'running' && isActive && !st.vote && st.card && (
        <div className="bottom-buttons">
          <PlayerPicker room={room} st={st} />
          {st.canSkip && voters.length > 0 && (
            <button
              className="btn skip-btn"
              onClick={() => void room.send('skip:request', { gameCardId: st.card!.gameCardId })}
            >
              POMIŃ
            </button>
          )}
        </div>
      )}

      {room.error && <p className="error">{room.error}</p>}

      {st.status === 'ended' && (
        <>
          <Leaderboard st={st} />
          {onLeave && (
            <button className="btn btn--primary" onClick={onLeave}>
              Wyjdź z gry
            </button>
          )}
        </>
      )}

      {st.status === 'exhausted' && <ExhaustionRoom room={room} />}
      {ranking && (
        <Popup onClose={() => setRanking(false)} title="Ranking">
          <Leaderboard st={st} />
        </Popup>
      )}
      {queue && <QueuePopup st={st} onClose={() => setQueue(false)} />}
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

/**
 * The card title: for the active player it reads "Przekaż kartę osobie", for
 * everyone else "<activePlayer name> przekazuje kartę osobie", with the active
 * player's avatar shown above the name. When the card text starts with a comma,
 * the comma is kept at the end of that sentence and the rest of the text is
 * rendered on a new line.
 */
function CardHeading({
  isActive,
  activeName,
  activeAvatar,
  text,
}: {
  isActive: boolean;
  activeName: string;
  activeAvatar: string;
  text: string;
}): ReactElement {
  const statement = isActive ? 'Przekaż kartę osobie' : `${activeName} przekazuje kartę osobie`;
  return (
    <div className={`card__heading ${isActive ? 'card__heading--active' : ''}`}>
      {!isActive && <Avatar avatar={activeAvatar} size="m" />}
      {text.startsWith(',') ? (
        <>
          <div className="card__text">{statement},</div>
          <div className="card__text card__text--rest">{text.slice(1).trim()}</div>
        </>
      ) : (
        <div className="card__text">{statement + text}</div>
      )}
    </div>
  );
}

function PlayerPicker({ room, st }: { room: UseRoom; st: RoomState }): ReactElement {
  const [open, setOpen] = useState(false);
  const others = st.players.filter((p) => p.id !== st.activePlayerId);
  return (
    <>
      <button className="btn btn--primary pass-btn" onClick={() => setOpen(true)}>
        PRZEKAŻ
      </button>
      {open && (
        <Popup onClose={() => setOpen(false)} title="Przekaż kartę osobie">
          <div className="picker-grid">
            {others.map((o) => (
              <button
                key={o.id}
                className="picker-card"
                onClick={() => void room.send('turn:pass', { gameCardId: st.card!.gameCardId, toGamePlayerId: o.id })}
              >
                <Avatar avatar={o.avatar} size="m" />
                <span>{o.name}</span>
                {!o.connected && <span className="muted">(offline)</span>}
              </button>
            ))}
          </div>
        </Popup>
      )}
    </>
  );
}

function SkipPopup({ room }: { room: UseRoom }): ReactElement {
  const v = room.state!.vote!;
  const answer = (value: 'agree' | 'disagree' | 'dismiss'): void =>
    void room.send('skip:answer', { voteId: v.id, answer: value });
  return (
    <div className="popup">
      <div className="popup__panel">
        <p>Czy pominąć tę kartę?</p>
        <p>
          <strong>{room.state!.card?.text}</strong>
        </p>
        <div className="actions">
          <button className="btn btn--primary" onClick={() => answer('agree')}>
            ZGADZAM SIĘ
          </button>
          <button className="btn" onClick={() => answer('disagree')}>
            NIE ZGADZAM SIĘ
          </button>
          <button className="btn btn--ghost" onClick={() => answer('dismiss')}>
            POMIŃ GŁOSOWANIE
          </button>
        </div>
      </div>
    </div>
  );
}

/** The turn queue in its static initial order, highlighting the active player. */
function QueuePopup({ st, onClose }: { st: RoomState; onClose: () => void }): ReactElement {
  return (
    <Popup onClose={onClose} title="Kolejka">
      <ul className="queue">
        {st.players.map((pl) => (
          <li key={pl.id} className={pl.id === st.activePlayerId ? 'on-turn' : ''}>
            <Avatar avatar={pl.avatar} size="s" />
            <span>{pl.name}</span>
            {pl.id === st.activePlayerId && <span className="pill">Na ruchu</span>}
          </li>
        ))}
      </ul>
    </Popup>
  );
}

function Leaderboard({ st }: { st: RoomState }): ReactElement {
  const rows = [...st.players].sort((a, b) => b.received - a.received || a.name.localeCompare(b.name, 'pl'));
  return (
    <table className="board">
      <thead>
        <tr>
          <th>Gracz</th>
          <th>Otrzymane</th>
          <th>Pominięte</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((pl) => (
          <tr key={pl.id}>
            <td>{pl.name}</td>
            <td>{pl.received}</td>
            <td>{pl.skipped}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function activePlayer(st: RoomState) {
  return st.players.find((p) => p.id === st.activePlayerId);
}

function activeOtherPlayers(st: RoomState, myId: string | undefined) {
  return st.players.filter((p) => p.id !== st.activePlayerId && p.id !== myId && p.connected);
}
