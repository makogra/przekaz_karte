/**
 * Phase 4 acceptance (docker-gated): three browser contexts play a full game.
 * Requires the server + Postgres seeded with an admin and imported cards
 * (`docker compose -f docker-compose.e2e.yml up --build` does all of that).
 *
 * The admin who creates the game is also a seat in the queue (architecture:
 * "the administrator is also a player"). So alongside the three UI players
 * there is a 4th, headless admin seat. Whenever it is the admin's turn we
 * advance it over the admin socket so the test always lands on a real page.
 */
import { test, expect, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';
import type { RoomState } from '@cardgame/shared';

const API = process.env['MY_API_URL'] ?? 'http://127.0.0.1:3000/api';

const ADMIN_USER = process.env['E2E_ADMIN_USER'] ?? 'admin';
const ADMIN_PASS = process.env['E2E_ADMIN_PASS'] ?? 'admin-haslo';

let cookie: string;

async function adminLogin(): Promise<string> {
  const res = await fetch(`${API}/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: ADMIN_USER, password: ADMIN_PASS }),
  });
  expect(res.ok).toBe(true);
  return res.headers.get('set-cookie') ?? '';
}

async function createGame(): Promise<{ code: string; seats: Record<'gameId' | 'adminSeatId' | 'adminToken', string> }> {
  const cats = await fetch(`${API}/categories`, { headers: { cookie } }).then((r) => r.json());
  expect(cats.length).toBeGreaterThan(0);
  const res = await fetch(`${API}/games`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({
      name: 'E2E',
      adminName: 'Admin',
      adminAvatar: 'a',
      categoryIds: [cats[0].id],
      skipThreshold: 1,
    }),
  });
  const body = await res.json();
  expect(res.ok).toBe(true);
  return { code: body.code, seats: body };
}

async function joinViaPage(page: Page, code: string, name: string, avatar: string): Promise<string> {
  await page.goto(`/#${code}`);
  await page.fill('input[placeholder="Twoje imię"]', name);
  await page.waitForTimeout(150);
  await page.locator('.avatar-btn', { hasText: '' }).nth(avatar.charCodeAt(0) - 97).click();
  await page.waitForSelector('.lobby, .game', { timeout: 20_000 });
  const got = await page.evaluate(() => localStorage.getItem('card_join'));
  expect(got).toBeTruthy();
  return (JSON.parse(got ?? '{}') as { seatId: string }).seatId;
}

/** Waits until the admin socket has a live snapshot (game running + card dealt). */
async function waitRunning(admin: Socket, now: () => RoomState | null): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const st = now();
    if (st?.status === 'running' && st.card) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('game never started (no running state with a card)');
}

/**
 * Returns the browser `Page` whose turn it is. If the active seat is the
 * headless admin (or unknown), advances it by passing to the first browser
 * player over the admin socket, then picks up the next active turn.
 */
async function browserActivePage(
  admin: Socket,
  now: () => RoomState | null,
  browserSeats: string[],
  pages: Page[],
): Promise<Page> {
  const deadline = Date.now() + 60_000;
  let lastAdminPass: string | null = null;
  while (Date.now() < deadline) {
    const st = now();
    if (st?.status === 'running' && st.card && st.activePlayerId) {
      if (browserSeats.includes(st.activePlayerId)) {
        lastAdminPass = null;
        const idx = browserSeats.indexOf(st.activePlayerId);
        const page = pages[idx];
        try {
          if ((await page.locator('.active').textContent())?.includes('Twoja kolej')) return page;
        } catch {
          /* not rendered yet */
        }
      } else if (st.activePlayerId && st.card.gameCardId !== lastAdminPass) {
        // Active seat is not one of our pages (the admin seat): have the admin
        // pass to the first browser once (per card) to move the turn along.
        lastAdminPass = st.card.gameCardId;
        const target = browserSeats[0];
        admin.emit('command', { type: 'turn:pass', gameCardId: st.card.gameCardId, toGamePlayerId: target });
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('no active browser page found');
}

test('three players join and play a full game', async ({ browser }) => {
  test.setTimeout(180_000);
  cookie = await adminLogin();
  const { code, seats } = await createGame();

  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  const ctx3 = await browser.newContext();
  const a = await ctx1.newPage();
  const b = await ctx2.newPage();
  const c = await ctx3.newPage();

  const pages = [a, b, c];
  const seatA = await joinViaPage(a, code, 'Asia', 'a');
  const seatB = await joinViaPage(b, code, 'Basia', 'b');
  const seatC = await joinViaPage(c, code, 'Celina', 'c');
  const browserSeats = [seatA, seatB, seatC];
  expect(browserSeats.filter(Boolean)).toHaveLength(3);

  // Lobby shows the players on every page.
  await expect(a.locator('.lobby')).toBeVisible();
  await expect(a.locator('.queue__name', { hasText: 'Basia' })).toBeVisible();
  await expect(b.locator('.queue__name', { hasText: 'Celina' })).toBeVisible();

  // Admin watches the room over a socket (also its own seat).
  let adminState: RoomState | null = null;
  const now = () => adminState;
  const adminSocket = io(
    `${(process.env['MY_API_URL'] ?? 'http://127.0.0.1:3000').replace(/\/api\/?$/, '')}/rooms`,
    { auth: { token: seats.adminToken }, transports: ['websocket'] },
  );
  await new Promise<void>((resolve, reject) => {
    adminSocket.on('connect', () => adminSocket.emit('command', { type: 'game:start' }));
    adminSocket.on('room:state', (s: RoomState) => {
      adminState = s;
      // Resolve as soon as we have our first running snapshot with a card so
      // the test can go on and drive the turn; waitRunning() below re-checks.
      if (s.status === 'running' && s.card) resolve();
    });
    adminSocket.on('connect_error', reject);
    adminSocket.on('disconnect', () => resolve());
  });
  await waitRunning(adminSocket, now);

  // If the admin (seat) is active first, it passes to a browser; then a
  // browser page becomes active. Drive a browser-to-browser pass.
  const first = await browserActivePage(adminSocket, now, browserSeats, pages);
  const activeSeat = now()!.activePlayerId!;
  const targetSeat = browserSeats.find((s) => s !== activeSeat)!;
  await first.locator('.picker select').selectOption({ value: targetSeat });
  await first.click('button:has-text("PRZEKAŻ")');
  // Turn leaves the passing browser.
  await expect(first.locator('.active')).not.toHaveText(/Twoja kolej/, { timeout: 20_000 });

  // A successful skip vote on whichever browser page is active next.
  const requester = await browserActivePage(adminSocket, now, browserSeats, pages);
  await requester.click('button:has-text("POMIŃ")');
  await expect(requester.getByText('Trwa głosowanie')).toBeVisible();
  const voter = pages.find((p) => p !== requester)!;
  await voter.click('.popup button:text-is("ZGADZAM SIĘ")');
  await expect(requester.getByText('Trwa głosowanie')).not.toBeVisible({ timeout: 20_000 });

  // A failed skip: active requests POMIŃ, a voter disagrees, popup closes.
  const fr = await browserActivePage(adminSocket, now, browserSeats, pages);
  await fr.click('button:has-text("POMIŃ")');
  await expect(fr.getByText('Trwa głosowanie')).toBeVisible();
  const fv = pages.find((p) => p !== fr)!;
  await fv.click('.popup button:text-is("NIE ZGADZAM SIĘ")');
  await expect(fv.locator('.popup')).not.toBeVisible();
  // Others may still agree, so the vote fails only at its 20 s timeout. The
  // active player then keeps the card and can still pass it.
  await expect(fr.getByText('Trwa głosowanie')).not.toBeVisible({ timeout: 30_000 });
  await expect(fr.getByRole('button', { name: 'PRZEKAŻ' })).toBeVisible();
  await expect(fr.getByRole('button', { name: 'POMIŃ', exact: true })).not.toBeVisible();

  // A refresh keeps the player's seat.
  await fr.reload();
  await expect(fr.getByText('Twoja kolej')).toBeVisible({ timeout: 20_000 });

  await ctx1.close();
  await ctx2.close();
  await ctx3.close();
  adminSocket.disconnect();
});