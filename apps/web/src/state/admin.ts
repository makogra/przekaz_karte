/**
 * Pure app-state for the admin flow (Phase 5): logging in, creating a game, and
 * then driving that game as the admin seat in the room. Kept reducer-style so
 * the screen transitions are unit-testable without a browser.
 */

export type AdminScreen = 'login' | 'create' | 'room';

export interface AdminSession {
  token: string;
  seatId: string;
  code: string;
  gameName: string;
}

export interface AdminState {
  screen: AdminScreen;
  username: string;
  error: string | null;
  session: AdminSession | null;
}

export const initialAdminState: AdminState = {
  screen: 'login',
  username: '',
  error: null,
  session: null,
};

export type AdminAction =
  | { type: 'field'; field: 'username' | 'password'; value: string }
  | { type: 'loggedIn' }
  | { type: 'created'; session: AdminSession }
  | { type: 'error'; message: string }
  | { type: 'clearError' }
  | { type: 'logout' };

export function reduceAdmin(state: AdminState, action: AdminAction): AdminState {
  switch (action.type) {
    case 'field':
      return { ...state, [action.field]: action.value, error: null };
    case 'loggedIn':
      return { ...state, screen: 'create', error: null };
    case 'created':
      return { ...state, screen: 'room', session: action.session, error: null };
    case 'error':
      return { ...state, error: action.message };
    case 'clearError':
      return { ...state, error: null };
    case 'logout':
      return { ...initialAdminState };
    default:
      return state;
  }
}

/**
 * The shareable invite link for a code. The server leaves this to the client:
 * the code alone is not an address. See architecture §7 (join by link/QR).
 */
export function buildInviteUrl(code: string, origin = globalThis.location?.origin ?? ''): string {
  return `${origin}/#${encodeURIComponent(code)}`;
}

/** Human "remaining time" for the invite expiry countdown (invites last 10 min). */
export function formatRemaining(ms: number): string {
  if (ms <= 0) return '0:00';
  const totalSeconds = Math.max(1, Math.ceil(ms / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}