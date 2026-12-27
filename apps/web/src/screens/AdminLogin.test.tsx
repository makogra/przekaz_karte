import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminLogin } from './AdminLogin';

vi.mock('../net/api', () => ({
  api: { adminLogin: vi.fn(async () => ({ ok: true as const })) },
}));

function Harness({ onLoggedIn = vi.fn() }: { onLoggedIn?: () => void }) {
  const [username, setUsername] = useState('');
  return (
    <AdminLogin
      username={username}
      error={null}
      onUser={setUsername}
      onLoggedIn={onLoggedIn}
      onError={() => {}}
      onCancel={() => {}}
    />
  );
}

describe('AdminLogin', () => {
  it('disables the submit button until both fields are filled', () => {
    render(<AdminLogin username="" error={null} onUser={() => {}} onLoggedIn={() => {}} onError={() => {}} onCancel={() => {}} />);
    expect((screen.getByText('Zaloguj się') as HTMLButtonElement).disabled).toBe(true);
  });

  it('logs in and calls onLoggedIn', async () => {
    const user = userEvent.setup();
    const onLoggedIn = vi.fn();
    render(<Harness onLoggedIn={onLoggedIn} />);

    await user.type(screen.getByLabelText('Login'), 'admin');
    await user.type(screen.getByLabelText('Hasło'), 'sekret');
    await user.click(screen.getByText('Zaloguj się'));

    await waitFor(() => expect(onLoggedIn).toHaveBeenCalledTimes(1));
  });

  it('surfaces a login error banner', () => {
    render(<AdminLogin username="" error="Błędne dane logowania." onUser={() => {}} onLoggedIn={() => {}} onError={() => {}} onCancel={() => {}} />);
    expect(screen.getByText('Błędne dane logowania.')).toBeTruthy();
  });
});