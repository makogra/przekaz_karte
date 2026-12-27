import { describe, expect, it } from 'vitest';
import { reduceAdmin, initialAdminState, buildInviteUrl, formatRemaining } from './admin';

describe('admin reducer', () => {
  it('leaves login for the create screen on success', () => {
    const s = reduceAdmin(initialAdminState, { type: 'loggedIn' });
    expect(s.screen).toBe('create');
  });

  it('stores the session and moves to the room on create', () => {
    const session = { token: 't', seatId: 's', code: 'abc', gameName: 'Partia' };
    const s = reduceAdmin(initialAdminState, { type: 'created', session });
    expect(s.screen).toBe('room');
    expect(s.session).toEqual(session);
  });

  it('records a login error', () => {
    const s = reduceAdmin(initialAdminState, { type: 'error', message: 'Błąd' });
    expect(s.error).toBe('Błąd');
    expect(s.screen).toBe('login');
  });

  it('resets to login on logout', () => {
    const started = reduceAdmin(initialAdminState, { type: 'loggedIn' });
    const out = reduceAdmin(started, { type: 'logout' });
    expect(out.screen).toBe('login');
    expect(out.session).toBeNull();
    expect(out.username).toBe('');
  });
});

describe('invite helpers', () => {
  it('builds a shareable code URL', () => {
    expect(buildInviteUrl('abcd2345', 'https://gry.example')).toBe('https://gry.example/#abcd2345');
  });

  it('URL-encodes the code', () => {
    expect(buildInviteUrl('a b!', 'https://gry.example')).toBe('https://gry.example/#a%20b!');
  });

  it('formats remaining time as m:ss', () => {
    expect(formatRemaining(0)).toBe('0:00');
    expect(formatRemaining(-500)).toBe('0:00');
    expect(formatRemaining(9_000)).toBe('0:09');
    expect(formatRemaining(150_000)).toBe('2:30');
    expect(formatRemaining(10 * 60 * 1000)).toBe('10:00');
  });
});