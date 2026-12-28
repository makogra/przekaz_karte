import { useState, useEffect } from 'react';
import type { ReactElement } from 'react';
import { api } from '../net/api';
import type { StoredSession } from '../state/session';
import type { AppState } from '../state/app';
import { Avatar } from '../components/Avatar';

interface Props {
  state: AppState;
  onCode: (code: string) => void;
  onInfo: (name: string, hasPassword: boolean) => void;
  onUsername: (username: string) => void;
  onAvatar: (avatar: string) => void;
  onJoined: (session: StoredSession) => void;
  onError: (message: string) => void;
}

/**
 * Step 1 of the join flow: enter the invite code, then pick a username and an
 * avatar (reusing avatars the server has seen for that name, per architecture §6).
 */
export function JoinScreen(p: Props): ReactElement {
  const [avaliable, setAvatars] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');

  // Auto-resolve a code from the URL hash (invite links) when present.
  useEffect(() => {
    if (p.state.code.length >= 3 && p.state.gameName === null) {
      void resolveCode(p.state.code);
    }
    // intentional: only re-run when the code changes
  }, [p.state.code]);

  async function resolveCode(code: string): Promise<void> {
    p.onCode(code.trim());
    if (code.trim().length < 3) return;
    setBusy(true);
    try {
      const info = await api.inviteInfo(code.trim());
      p.onInfo(info.name, info.hasPassword);
    } catch (e) {
      p.onError((e as Error).message || 'Nieznany kod zaproszenia.');
    } finally {
      setBusy(false);
    }
  }

  async function loadAvatars(name: string): Promise<void> {
    p.onUsername(name);
    if (name.trim().length < 2 || !p.state.code) return;
    try {
      const { avatars } = await api.identities(p.state.code, name.trim());
      setAvatars(avatars);
    } catch {
      setAvatars([]);
    }
  }

  async function join(avatar: string): Promise<void> {
    p.onAvatar(avatar);
    setBusy(true);
    try {
      const res = await api.join(p.state.code, {
        username: p.state.username.trim(),
        avatarKey: avatar,
        password: p.state.hasPassword ? password : undefined,
      });
      p.onJoined({ token: res.sessionToken, seatId: res.gamePlayerId, code: p.state.code });
    } catch (e) {
      p.onError((e as Error).message || 'Nie udało się dołączyć.');
    } finally {
      setBusy(false);
    }
  }

  const allAvatars = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  // Always let the player pick freely; avatars already used with this name are
  // merely highlighted (architecture §6), not restricted to.
  const usedAvatars = new Set(avaliable);
  const avatarChoices = allAvatars;
  const ready = !p.state.hasPassword || password.trim().length > 0;

  return (
    <div className="card join">
      <h1>Dołącz do gry</h1>
      <label>
        Kod zaproszenia
        <input
          value={p.state.code}
          onChange={(e) => void resolveCode(e.currentTarget.value)}
          placeholder="np. abcd2345"
          inputMode="text"
        />
      </label>
      {p.state.code.length >= 3 && p.state.gameName && (
        <>
          <p className="muted">Gra: {p.state.gameName}</p>
          {p.state.hasPassword && (
            <label>
              Hasło
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
                placeholder="Hasło gry"
              />
            </label>
          )}
          <label>
            Imię
            <input
              value={p.state.username}
              onChange={(e) => void loadAvatars(e.currentTarget.value)}
              placeholder="Twoje imię"
            />
          </label>
          {ready && p.state.username.trim().length >= 2 && (
            <div className="avatars">
              {avatarChoices.map((a) => (
                <button
                  key={a}
                  className={`avatar-btn${usedAvatars.has(a) ? ' used' : ''}`}
                  disabled={busy}
                  onClick={() => void join(a)}
                  aria-label={`Wybierz awatar ${a}`}
                >
                  <Avatar avatar={a} />
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {p.state.error && <p className="error">{p.state.error}</p>}
    </div>
  );
}