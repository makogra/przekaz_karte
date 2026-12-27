import type { ReactElement } from 'react';
import { GAME_NAME } from '@cardgame/shared';

/**
 * Phase 0 placeholder: an empty shell. The real screens (join, lobby, game,
 * admin) are built in phases 4 and 5, driven by the `room:state` snapshot.
 */
export function App(): ReactElement {
  return (
    <main className="app">
      <h1 className="app__title">{GAME_NAME}</h1>
    </main>
  );
}