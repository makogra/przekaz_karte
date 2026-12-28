/**
 * Lightweight API client for the player-facing HTTP endpoints. Server calls
 * are unauthenticated for players (identity/join are guarded by the invite code
 * and, on games with a password, that password).
 */

export interface InviteInfo {
  gameId: string;
  name: string;
  hasPassword: boolean;
}

export interface JoinResult {
  gamePlayerId: string;
  gameId: string;
  sessionToken: string;
}

export const API_BASE = '/api';

const HTTP_ERRORS: Record<string, string> = {
  INVITE_UNKNOWN: 'Zaproszenie wygasło lub nie istnieje.',
  PASSWORD_REQUIRED: 'Podaj hasło gry.',
  BAD_PASSWORD: 'Błędne hasło gry.',
  BAD_USERNAME: 'Podaj imię.',
  BAD_AVATAR: 'Wybierz awatar.',
  GAME_ENDED: 'Ta gra już się zakończyła.',
  ADMIN_SEAT: 'To miejsce administratora. Wybierz inne imię lub awatar.',
};

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  const message = body?.message;
  return message ? (HTTP_ERRORS[message] ?? message) : `HTTP ${res.status}`;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(await errorText(res));
  }
  return (await res.json()) as T;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'include' });
  if (!res.ok) {
    throw new Error(await errorText(res));
  }
  return (await res.json()) as T;
}

export interface CategoryInfo {
  id: string;
  name: string;
}

export interface CreateGameInput {
  name: string;
  adminName: string;
  adminAvatar: string;
  categoryIds: string[];
  password?: string;
  skipThreshold?: number;
}

export interface CreateGameResult {
  gameId: string;
  code: string;
  adminSeatId: string;
  adminToken: string;
}

export const api = {
  inviteInfo(code: string): Promise<InviteInfo> {
    return get<InviteInfo>(`/invites/${encodeURIComponent(code)}`);
  },
  identities(code: string, username: string): Promise<{ avatars: string[] }> {
    return post(`/invites/${encodeURIComponent(code)}/identities`, { username });
  },
  join(code: string, body: { username: string; avatarKey: string; password?: string }): Promise<JoinResult> {
    return post(`/invites/${encodeURIComponent(code)}/join`, body);
  },
  adminLogin(username: string, password: string): Promise<{ ok: true }> {
    return post('/admin/login', { username, password });
  },
  adminLogout(): Promise<{ ok: true }> {
    return post('/admin/logout', {});
  },
  categories(): Promise<CategoryInfo[]> {
    return get('/categories');
  },
  createGame(input: CreateGameInput): Promise<CreateGameResult> {
    return post('/games', input);
  },
};