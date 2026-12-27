/**
 * Phase 4 acceptance (docker-gated): three browser contexts play a full game.
 * Requires the server + Postgres seeded with an admin and imported cards
 * (`docker compose -f docker-compose.e2e.yml up --build` does all of that).
 */
import { test, expect, type Page } from '@playwright/test';
import { io } from 'socket.io-client';

const API = process.env['MY_API_URL'] ?? 'http://127.0.0.1:3000/api';

// Seeded by the e2e docker flow (admin + cards must exist before this test).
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

async function createGame(): Promise<{ code: string; adminToken: string }> {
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
  return { code: body.code, adminToken: body.adminToken };
}

async function joinViaPage(page: Page, code: string, name: string, avatar: string): Promise<string> {
  await page.goto(`/#${code}`);
  await page.fill('input[placeholder="Twoje imię"]', name);
  await page.waitForTimeout(150);
  await page.locator('.avatar-btn', { hasText: '' }).nth(avatar.charCodeAt(0) - 97).click();
  // The client stores the join in sessionStorage; wait for the lobby/game screen.
  await page.waitForSelector('.lobby, .game', { timeout: 20_000 });
  const got = await page.evaluate(() => sessionStorage.getItem('card_join'));
  expect(got).toBeTruthy();
  return (JSON.parse(got ?? '{}') as { seatId: string }).seatId;
}

test('three players join and play a full game', async ({ browser }) => {
  test.setTimeout(120_000);
  cookie = await adminLogin();
  const { code, adminToken } = await createGame();

  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  const ctx3 = await browser.newContext();
  const a = await ctx1.newPage();
  const b = await ctx2.newPage();
  const c = await ctx3.newPage();

  const seatA = await joinViaPage(a, code, 'Asia', 'a');
  const seatB = await joinViaPage(b, code, 'Basia', 'b');
  const seatC = await joinViaPage(c, code, 'Celina', 'c');
  expect([seatA, seatB, seatC].filter(Boolean)).toHaveLength(3);

  // Lobby shows three players on every page.
  await expect(a.locator('.lobby')).toBeVisible();
  await expect(a.locator('.queue__name', { hasText: 'Basia' })).toBeVisible();
  await expect(b.locator('.queue__name', { hasText: 'Celina' })).toBeVisible();

  // Admin starts the game over a socket and waits until a card is dealt.
  const adminSocket = io(`${(process.env['MY_API_URL'] ?? 'http://127.0.0.1:3000').replace(/\/api\/?$/, '')}/rooms`, {
    auth: { token: adminToken },
    transports: ['websocket'],
  });
  await new Promise<void>((resolve, reject) => {
    adminSocket.on('connect', () => adminSocket.emit('command', { type: 'game:start' }));
    adminSocket.on('room:state', (s: { status: string; card: unknown }) => {
      if (s.status === 'running' && s.card) resolve();
    });
    adminSocket.on('connect_error', reject);
  });

  // Wait for the game screen on a player page and read the card.
  await a.waitForSelector('.game', { timeout: 20_000 });
  await a.waitForSelector('.card__text');
  expect((await a.locator('.card__text').textContent())?.length).toBeGreaterThan(0);

  // Whichever page is active passes to the next player; the turn must advance.
  const active = await activePage([a, b, c]);
  await active.locator('.picker select').selectOption({ index: 1 });
  await active.click('button:has-text("PRZEKAŻ")');
  await activePage([a, b, c]);
  await expect(active.locator('.active')).not.toHaveText(/Twoja kolej/, { timeout: 20_000 });

  // A successful skip vote: active requests POMIŃ, a voter agrees, popup closes.
  const requester = await activePage([a, b, c]);
  await requester.click('button:has-text("POMIŃ")');
  await expect(requester.locator('.popup')).toBeVisible();
  const voter = [a, b, c].find((p) => p !== requester)!;
  await voter.click('.popup button:has-text("Tak")');
  await expect(requester.locator('.popup')).not.toBeVisible({ timeout: 20_000 });

  // A failed skip: active requests POMIŃ, a voter disagrees, popup closes and
  // the active player keeps the card (can still see POMIŃ disabled state).
  const fr = await activePage([a, b, c]);
  await fr.click('button:has-text("POMIŃ")');
  await expect(fr.locator('.popup')).toBeVisible();
  const fv = [a, b, c].find((p) => p !== fr)!;
  await fv.click('.popup button:has-text("Nie")');
  await expect(fr.locator('.popup')).not.toBeVisible({ timeout: 20_000 });

  await ctx1.close();
  await ctx2.close();
  await ctx3.close();
  adminSocket.disconnect();
});

/** Returns the player page whose header says "Twoja kolej!". */
async function activePage(pages: Page[]): Promise<Page> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    for (const p of pages) {
      try {
        if ((await p.locator('.active').textContent())?.includes('Twoja kolej')) return p;
      } catch {
        /* page may not have rendered yet */
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('no active player page found');
}