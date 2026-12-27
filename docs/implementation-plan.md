# Implementation plan

Related: [architecture.md](architecture.md), [database.md](database.md).

Each phase ends with something that runs and is tested. Do them in order.

## Phase 0: Skeleton

- [x] pnpm workspace with `apps/server`, `apps/web`, `packages/shared`, `packages/game-engine`
- [x] TypeScript strict mode, ESLint, Prettier, Vitest
- [x] Docker Compose with PostgreSQL for development
- [x] Scripts: `dev`, `build`, `lint`, `test`; record them in `AGENTS.md`

**Done when:** a fresh clone installs, lints, tests and serves an empty page.

## Phase 1: Database and cards

- [x] Drizzle schema and first migration
- [x] Card file schema and `cards:import` command
- [x] A few sample categories in Polish
- [x] `admin:create` command (prompts for the password, stores an argon2id hash)

**Done when:** importing twice changes nothing, editing a card's text keeps its id, and a duplicate id fails the import.

## Phase 2: Game engine

- [x] State and command types
- [x] Start, pass, queue advance, late join
- [x] Skip vote: open, answer, succeed, fail, time out
- [x] Disconnect, reconnect, grace expiry
- [x] Pause, resume, exhaustion, repetition, end

Test cases to include:

- Pass to self is refused; pass to a disconnected player works.
- Disconnected players are passed over and the queue wraps.
- A command for an old card is refused.
- A threshold higher than the number of voters is capped.
- A failed vote blocks a second one on the same card.
- A reconnect within 10 s changes nothing; after it, the card is abandoned.

**Done when:** every rule in [architecture.md](architecture.md) section 5 has a test, with time passed in rather than read from the clock.

## Phase 3: Server

- [x] Admin login and session
- [x] Create game, invites, identity lookup, join
- [x] Game service: per-game queue, transaction, broadcast
- [x] Card selection and card views
- [x] Socket.IO gateway with authentication
- [x] Timers, restored or cleared on restart
- [x] Rate limits on join and login

Done when covered by `apps/server/src/integration/playgame.integration.test.ts`:
integration tests against a real PostgreSQL play a full game with three socket
clients, including exhaustion, and two simultaneous passes produce one result.

## Phase 4: Client, playing a game

- [~] Join flow with placeholder avatars (coloured shapes with a symbol) — screens, API + socket layers done
- [~] Lobby with player list and queue order — done; admin Start button
- [~] Game screen, recipient selector, skip popup, ranking — done
- [ ] Connection states and automatic reconnect — banner only, full auto-reconnect pending
- [ ] Playwright end-to-end test (three browser contexts)

**Done when:** a Playwright test runs three browser contexts through join, pass, a successful skip and a failed skip.

## Phase 5: Admin and invitations

- [ ] Login and create-game screens
- [ ] Start, pause, end, reorder queue (up and down buttons are enough)
- [ ] Exhaustion notice with its two choices
- [ ] Settings popup: invitation link and QR code with remaining time

**Done when:** a game can be run from phones alone.

## Phase 6: Phones and deployment

- [ ] PWA manifest and icons, Wake Lock, heartbeat tuning
- [ ] Production image, Caddy, Compose
- [ ] Start and stop instructions, DNS update, backup and restore
- [ ] Test on a real iPhone and Android phone over mobile data: lock the screen, switch apps, lose signal

**Done when:** a restore from backup has been tried and a test game works over separate networks.

## Phase 7: Play-test

- [ ] Write enough cards for an evening
- [ ] Play with friends and note what annoys people
- [ ] Revisit the 10 s grace period, 20 s vote timeout and default threshold

## Later

- Avatar artwork from a GitHub repository. Check that its licence allows this use before copying.
- More voting rules, queue modes, and optional categories inspired by „Pijesz jeżeli".
- Removing a player from a running game (not in the current requirements; a player who leaves stays in the list and is passed over).

## Decisions to confirm

The design assumes these. None blocks phase 0 or 1 except the card fields.

| Question | Assumed |
| --- | --- |
| Silent voters | Vote fails after 20 s |
| Next player is disconnected | Passed over, keeps their place |
| Card fields | `id`, `text` |
| Nobody else connected on **POMIŃ** | Refused |
| Minimum players | 2 |
| Pause during a vote | Vote cancelled, may be requested again |
