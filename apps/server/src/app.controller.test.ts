import { describe, expect, it } from 'vitest';
import { AppController } from './app.controller';
import { GAME_NAME } from '@cardgame/shared';

describe('AppController', () => {
  it('reports healthy with the shared brand', () => {
    const controller = new AppController();
    const health = controller.health();
    expect(health.ok).toBe(true);
    expect(health.game).toBe(GAME_NAME);
  });
});