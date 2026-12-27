import { describe, expect, it } from 'vitest';
import { reduceApp, initialState, screenForStatus } from './app';

describe('app reducer', () => {
  it('enters password screen when the room is password-protected', () => {
    const s = reduceApp(initialState, { type: 'info', name: 'Partia', hasPassword: true });
    expect(s.screen).toBe('password');
    expect(s.gameName).toBe('Partia');
  });

  it('goes to awaiting (join) when no password is needed', () => {
    const s = reduceApp(initialState, { type: 'info', name: 'Partia', hasPassword: false });
    expect(s.screen).toBe('awaiting');
  });

  it('stores the session token after joining', () => {
    const s = reduceApp(initialState, { type: 'joined', token: 't' });
    expect(s.token).toBe('t');
    expect(s.screen).toBe('session');
  });

  it('records a socket ack error as the display error', () => {
    const s = reduceApp(initialState, { type: 'ack', ack: { error: 'NOT_ACTIVE', text: 'To nie Twoja kolej.' } });
    expect(s.error).toBe('To nie Twoja kolej.');
  });

  it('clears the error and keeps the screen', () => {
    const errored = reduceApp(initialState, { type: 'ack', ack: { error: 'X' } });
    const cleared = reduceApp(errored, { type: 'clearError' });
    expect(cleared.error).toBeNull();
  });

  it('resets to the join screen', () => {
    const s = reduceApp(initialState, { type: 'joined', token: 't' });
    const reset = reduceApp(s, { type: 'reset' });
    expect(reset.screen).toBe('join');
    expect(reset.token).toBeNull();
  });
});

describe('screenForStatus', () => {
  it('maps lobby to the lobby screen and running/paused/exhausted to the game screen', () => {
    expect(screenForStatus('lobby')).toBe('lobby');
    expect(screenForStatus('running')).toBe('game');
    expect(screenForStatus('paused')).toBe('game');
    expect(screenForStatus('exhausted')).toBe('game');
    expect(screenForStatus('ended')).toBe('join');
  });
});