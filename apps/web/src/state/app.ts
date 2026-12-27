import type { Ack } from '../net/socket';

/**
 * App-level state machine for the player client. Kept pure and dependencv-free
 * so it is trivially unit-testable. It turns HTTP answers, socket acks and
 * room snapshots into a single `view` the UI renders.
 */

export type Screen = 'join' | 'awaiting' | 'password' | 'lobby' | 'game' | 'session';

export interface AppState {
  screen: Screen;
  code: string;
  username: string;
  avatarKey: string | null;
  /** Identity-carrying session token after http join. */
  token: string | null;
  gameName: string | null;
  hasPassword: boolean;
  /** Final screen a running room should show (game or lobby). */
  roomStatus: 'lobby' | 'running' | 'paused' | 'exhausted' | 'ended' | null;
  /** Display error for dialogs / banners. */
  error: string | null;
  clear: boolean;
}

export const initialState: AppState = {
  screen: 'join',
  code: '',
  username: '',
  avatarKey: null,
  token: null,
  gameName: null,
  hasPassword: false,
  roomStatus: null,
  error: null,
  clear: false,
};

export type AppAction =
  | { type: 'code'; code: string }
  | { type: 'info'; name: string; hasPassword: boolean }
  | { type: 'requirePassword' }
  | { type: 'username'; username: string }
  | { type: 'avatar'; avatarKey: string }
  | { type: 'joined'; token: string }
  | { type: 'roomStatus'; status: AppState['roomStatus'] }
  | { type: 'error'; message: string }
  | { type: 'clearError' }
  | { type: 'ack'; ack: Ack }
  | { type: 'reset' };

export function reduceApp(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'code':
      return { ...state, code: action.code, error: null };
    case 'info':
      return {
        ...state,
        gameName: action.name,
        hasPassword: action.hasPassword,
        screen: action.hasPassword ? 'password' : 'awaiting',
        error: null,
      };
    case 'requirePassword':
      return { ...state, screen: 'password', error: null };
    case 'username':
      return { ...state, username: action.username, error: null };
    case 'avatar':
      return { ...state, avatarKey: action.avatarKey, error: null };
    case 'joined':
      return { ...state, token: action.token, screen: 'session', error: null };
    case 'roomStatus':
      return { ...state, roomStatus: action.status };
    case 'error':
      return { ...state, error: action.message, screen: state.screen === 'session' ? 'session' : state.screen };
    case 'clearError':
      return { ...state, error: null };
    case 'ack':
      return {
        ...state,
        error: action.ack.error ? action.ack.text ?? action.ack.error : null,
      };
    case 'reset':
      return { ...initialState, screen: 'join' };
    default:
      return state;
  }
}

/** Map the room status to the screen that shows it, for a joined client. */
export function screenForStatus(status: AppState['roomStatus']): Screen {
  switch (status) {
    case 'lobby':
      return 'lobby';
    case 'running':
    case 'paused':
    case 'exhausted':
      return 'game';
    default:
      return 'join';
  }
}