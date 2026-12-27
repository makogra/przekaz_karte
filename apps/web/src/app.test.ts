import { describe, expect, it } from 'vitest';
import { GAME_NAME } from '@cardgame/shared';

describe('web shell', () => {
  it('brands the app as the Polish game name', () => {
    expect(GAME_NAME).toBe('Podaj kartę');
  });
});