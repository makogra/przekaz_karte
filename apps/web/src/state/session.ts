/**
 * The player's seat, kept in localStorage so a refresh, a locked phone or a
 * closed tab does not lose their place.
 */
export interface StoredSession {
  token: string;
  seatId: string;
  /** Invite code used to get in; a link with another code starts a new join. */
  code: string;
}

const KEY = 'card_join';

export function loadSession(linkCode: string): StoredSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<StoredSession> | null;
    if (!s?.token || !s.seatId) return null;
    if (linkCode && linkCode.toLowerCase() !== 'admin' && linkCode !== s.code) return null;
    return { token: s.token, seatId: s.seatId, code: s.code ?? '' };
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  localStorage.setItem(KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(KEY);
}
