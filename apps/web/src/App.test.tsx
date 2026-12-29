import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { App } from './App';

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe('admin link', () => {
  it('opens the login when #Admin is added to an open page', async () => {
    render(<App />);
    expect(screen.getByText('Dołącz do gry')).toBeTruthy();
    await act(async () => {
      window.location.hash = 'Admin';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.queryByText('Dołącz do gry')).toBeNull();
  });
});
