import { describe, expect, it } from 'vitest';
import { GAME_NAME, PROTOCOL_VERSION } from './index';

describe('shared branding', () => {
  it('names the game in Polish', () => {
    expect(GAME_NAME).toBe('Podaj kartę');
  });

  it('starts at protocol version 1', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});