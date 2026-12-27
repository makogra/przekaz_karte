import { useState } from 'react';
import type { ReactElement } from 'react';
import { api } from '../net/api';

interface Props {
  username: string;
  error: string | null;
  onUser: (username: string) => void;
  onLoggedIn: () => void;
  onError: (message: string) => void;
  onCancel: () => void;
}

/** Admin login (Phase 5). Only the administrator authenticates; players never do. */
export function AdminLogin(p: Props): ReactElement {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!p.username.trim() || !password) return;
    setBusy(true);
    try {
      await api.adminLogin(p.username.trim(), password);
      p.onLoggedIn();
    } catch (err) {
      p.onError((err as Error).message || 'Błędne dane logowania.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card admin-login">
      <h1>Panel administratora</h1>
      <form onSubmit={(e) => void submit(e)} className="form">
        <label>
          Login
          <input value={p.username} onChange={(e) => p.onUser(e.currentTarget.value)} autoComplete="username" />
        </label>
        <label>
          Hasło
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
            autoComplete="current-password"
          />
        </label>
        {p.error && <p className="error">{p.error}</p>}
        <div className="actions">
          <button className="btn btn--primary" type="submit" disabled={busy || !p.username.trim() || !password}>
            Zaloguj się
          </button>
          <button className="btn btn--ghost" type="button" onClick={p.onCancel}>
            Wróć
          </button>
        </div>
      </form>
    </div>
  );
}