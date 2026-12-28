import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { RoomState } from '@cardgame/shared';
import { GameScreen } from '../screens/GameScreen';
import type { UseRoom } from '../state/useRoom';

function roomState(over: Partial<RoomState> = {}): RoomState {
  return {
    version: 1,
    status: 'running',
    players: [
      { id: 'p1', name: 'Asia', avatar: 'a', connected: true, isAdmin: true, received: 0, skipped: 0 },
      { id: 'p2', name: 'Bartek', avatar: 'b', connected: true, isAdmin: false, received: 0, skipped: 0 },
    ],
    activePlayerId: 'p1',
    card: { gameCardId: 'gc-1', text: 'Pytanie?', category: 'Znajomi' },
    vote: null,
    canSkip: true,
    ...over,
  };
}

function makeRoom(over: Partial<UseRoom> = {}): UseRoom {
  return {
    state: roomState(),
    connected: true,
    playerId: 'p1',
    error: null,
    send: vi.fn(async () => ({ ok: true })),
    ...over,
  };
}

describe('GameScreen', () => {
  it('shows the card text and the active player’s turn', () => {
    render(<GameScreen room={makeRoom()} />);
    expect(screen.getByText('Pytanie?')).toBeTruthy();
    expect(screen.getByText('Twoja kolej!')).toBeTruthy();
  });

  it('labels a non-active player as waiting', () => {
    render(<GameScreen room={makeRoom({ playerId: 'p2' })} />);
    expect(screen.getByText(/Kolej: Asia/)).toBeTruthy();
  });

  it('sends a skip request when POMIŃ is pressed', async () => {
    const send = vi.fn(async () => ({ ok: true }));
    render(<GameScreen room={makeRoom({ send })} />);
    const btn = screen.getByText('POMIŃ');
    btn.click();
    expect(send).toHaveBeenCalledWith(
      'skip:request',
      { gameCardId: 'gc-1' },
    );
  });

  it('keeps PRZEKAŻ available after a failed vote', () => {
    render(<GameScreen room={makeRoom({ state: roomState({ canSkip: false }) })} />);
    expect(screen.getByText('PRZEKAŻ')).toBeTruthy();
    expect(screen.queryByText('POMIŃ')).toBeNull();
  });

  it('shows the vote popup to a voter, not to the active player', () => {
    const send = vi.fn(async () => ({ ok: true }));
    const vote = { id: 'v1', deadline: new Date(Date.now() + 5000).toISOString(), pendingPlayerIds: ['p2'] };
    render(<GameScreen room={makeRoom({ state: roomState({ vote, canSkip: false }), send })} />);
    expect(screen.queryByText('ZGADZAM SIĘ')).toBeNull();
    cleanup();
    render(<GameScreen room={makeRoom({ state: roomState({ vote, canSkip: false }), playerId: 'p2' })} />);
    expect(screen.getByText('ZGADZAM SIĘ')).toBeTruthy();
  });
});