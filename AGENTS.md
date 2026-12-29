# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Project state

**Phase 0 (skeleton) is implemented** as a pnpm workspace. Phase 1 (cards/import,
DB schema + migrations, CLI) and Phase 2 (pure game engine) are implemented.
**Phase 3 (server)** is implemented behind the database: admin auth/sessions,
game creation, invite links, identity lookup, join (with reconnecting same
player), card selection, the Socket.IO gateway and room-state broadcasts.
**Phase 4 (client)** is implemented: join flow with placeholder avatars, a lobby
with queue order and admin start, the game screen (recipient picker, skip popup,
ranking), reconnect banner and a docker-gated three-context Playwright e2e.
**Phase 5 (admin + invitations)** is implemented in the client: admin login,
create-game screens, start/pause/resume/end, queue reordering, the exhaustion
choice, and an invite settings popup with a QR code and countdown.
**Phase 6 (phones + deployment)** is scaffolded: PWA manifest/icons + Wake Lock +
tuned socket heartbeats, a production Dockerfile/Compose/Caddy setup, and
backup/restore scripts with a deployment doc. The real-device acceptance (iPhone/
Android on mobile data, lock/signal-loss) remains manual.

| File | Covers |
| --- | --- |
| `idea.md` | Concept and first-release principle |
| `game_plan_and_rules.md` | Turn flow, skip voting, card selection, configurable settings |
| `requirements.md` | Functional and non-functional requirements, out-of-scope list, proposed stack |
| `ui_description.md` | Screens, popups, visual principles |
| `docs/architecture.md` | Proposed architecture, turn rules, protocol, deployment |
| `docs/database.md` | Proposed PostgreSQL schema, card selection, card file format |
| `docs/implementation-plan.md` | Build phases and decisions still to confirm |

Rules marked **(assumed)** in `docs/` have not been confirmed by the user.

## Repository layout

```
pnpm-workspace.yaml
compose.yaml              development Postgres (not built/tracked by tests)
tsconfig.base.json        strict TypeScript base, shared by every package
eslint.config.mjs         ESLint flat config (typescript-eslint recommended)
apps/server/              NestJS server (phases 0–3: health, auth, games, Socket.IO)
apps/web/                 React + Vite client (phases 4–6: join, lobby, game, admin, PWA, e2e)
packages/shared/          shared message types / Zod schemas / protocol DTOs
packages/game-engine/     pure turn and vote rules reducer (phase 2 complete)
```

## Tooling and commands

- Package manager: **pnpm** (recorded as `packageManager: pnpm@9.15.0`). Node >= 20.
- Language: TypeScript, strict mode everywhere (`strict`, `noUncheckedIndexedAccess`, …).
- Lint: ESLint flat config + Prettier. Tests: Vitest.

Run from the repository root:

| Command | What it does |
| --- | --- |
| `pnpm install` | Install all workspace packages |
| `pnpm lint` | Lint every package (recursively) |
| `pnpm test` | Run Vitest in every package |
| `pnpm build` | Type-check and build every package in dependency order |
| `pnpm dev` | Build `@cardgame/shared`, then run server + web dev servers in parallel |
| `pnpm format` | Format the whole repo with Prettier |

To run a single test in one package:

```sh
pnpm --filter @cardgame/server test
```

Run the web client on its own during development:

```sh
pnpm --filter @cardgame/web dev
```

To run the server on its own (requires `@cardgame/shared` to be built; `pnpm build`
does that):

```sh
pnpm --filter @cardgame/server dev
```

The server serves the built web client from `apps/web/dist` when present; in
development Vite serves it on port 5173 and the server listens on port 3000.
Challenge `/api/health`.

PostgreSQL local development lives in `compose.yaml`; bring it up with
`docker compose up -d db`.

### Database-backed commands (need Postgres up)

| Command | What it does |
| --- | --- |
| `pnpm --filter @cardgame/server db:migrate` | Apply `apps/server/migrations/*.sql` |
| `pnpm --filter @cardgame/server cards:import` | Import `cards/*.json` into the DB |
| `pnpm --filter @cardgame/server admin:create` | Insert an admin (hashed password) |

### Fully-Dockerized test command (recommended)

Spins up a throwaway PostgreSQL and runs the whole workspace suite (unit +
DB-backed integration tests) in an app container, exiting with the test result:

```sh
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from tests
```

The `db` service health-gates `tests`, which applies migrations and then runs
`pnpm test`. Locally (no Postgres reachable), the integration tests in
`apps/server/src/integration/` self-skip; the same command runs them fully.

### Dockerized end-to-end game test (Phase 4)

Builds the client + server, seeds an admin and cards, starts the server (which
also serves the web client) and runs the three-browser-context Playwright game:

```sh
docker compose -f docker-compose.e2e.yml up --build --abort-on-container-exit --exit-code-from e2e
```

The `e2e` container exposes the whole app on port 3000 and runs
`pnpm --filter @cardgame/web e2e`. It needs Chromium (installed in the image).

## The product

A Polish-language, mobile-first party card game (website/PWA) inspired by „Podaj kartę". Friends in one room join by link or QR code on their own phones and see the same card. The active player either passes it to someone (**PRZEKAŻ**) or asks to skip it (**POMIŃ**).

All visible text and card content is in Polish. Use the button labels exactly as written in the docs.

## Proposed stack

React + TypeScript, Node.js (NestJS is a candidate), Socket.IO, PostgreSQL, AWS. The stack is provisional: confirm it during architecture design before building on it. Hosting is meant to be spun up only when a game is planned, so keep deployment simple.

## Architectural constraints

- The server is authoritative for game state, turn changes, voting and statistics.
- The turn queue is an ordered list of player IDs, so join order and custom seating order use the same turn engine. Late joiners are appended to the end.
- Receiving a card and becoming the next active player are independent. The next active player always comes from the queue.
- A resolved skip increments the active player's skipped count and deals them a new card; their turn continues.
- Skip threshold and eligible voters are configurable (default: one agreement from anyone except the active player). Disagreeing and dismissing do not count as agreement.
- Categories are data imported from per-category JSON files. Adding one must not require code changes.
- Card exposure is recorded per player, per game, with a timestamp. Who played each card is recorded separately: for now, the active player who pressed **PRZEKAŻ**. Selection uses enabled categories only, never repeats within a game while unused cards remain, and prefers cards seen by the fewest players in the current group across earlier games. When the pool runs out, notify the administrator, who enables repetition (off by default) or ends the game.
- A refresh or dropped connection must not lose a player's place or stats, although players have no accounts.
- If a skip vote ends without enough agreement, the active player keeps the same card and must play it.
- The administrator is also a player and has a place in the queue.
- A player cannot pass a card to themselves (for now), but can pass to a disconnected player.
- An active player who disconnects has about 10 seconds to reconnect. After that, the next player in the queue becomes active with a new card.
- Only the administrator authenticates. Credentials are inserted into the database manually with hashed passwords; there is no registration or password reset.
- Invitation links and QR codes expire (about 10 minutes). Any player in the room can generate a new one, including mid-game.

## Player identity

Identity persists across games without accounts. After a player enters a username, the server searches the database for matches and shows the avatars already used with that name. The player picks their avatar from an earlier game, or chooses a new one. With no match, they go straight to choosing a new avatar. A person is therefore identified by username plus avatar, and card history attaches to that pair.

Avatar artwork will be taken from a GitHub repository later.

## Card files

One JSON file per category, each containing a list of card objects. The fields of a card object are not decided yet.

Each card's `text` is a **dangling phrase that completes the fixed sentence „Przekaż kartę osobie"**, not a full sentence, and the card text itself never includes that phrase. The client renders the card as `"Przekaż kartę osobie" + text`, so every card must read correctly after it (e.g. `", która najdłużej rozmawia przez telefon"`, `" z najbardziej niszowym hobby"`). All card content is in Polish.

## Scope

Build one reliable game mode first and keep it easy to extend, without turning it into a generic party-game platform. Out of scope for the first version: native apps, player accounts, scoring or achievements, chat, profiles, elaborate animations, multiple game modes, and a graphical card editor.

## Open questions

The documents do not settle these. Ask the user when a task depends on one:

- When a skip vote counts as failed if some eligible players never respond (timeout, or how disconnected players are treated).
- What happens when the next player in the queue is disconnected.
- The fields of a card object. Card history needs a way to identify a card that survives text edits.
