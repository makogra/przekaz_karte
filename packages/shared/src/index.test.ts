import { describe, expect, it } from 'vitest';
import { GAME_NAME, PROTOCOL_VERSION, CardFileSchema } from './index';

describe('shared branding', () => {
  it('names the game in Polish', () => {
    expect(GAME_NAME).toBe('Podaj kartę');
  });

  it('starts at protocol version 1', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it('validates a card file entry and rejects empty text', () => {
    expect(CardFileSchema.safeParse({ id: 'x', text: 'Treść?' }).success).toBe(true);
    expect(CardFileSchema.safeParse({ id: 'x', text: '  ' }).success).toBe(false);
    expect(CardFileSchema.safeParse({ id: 'x', text: 'T', extra: 1 }).success).toBe(false);
  });
});