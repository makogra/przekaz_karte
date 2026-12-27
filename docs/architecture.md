# Architecture

Status: proposal. Related: [database.md](database.md), [implementation-plan.md](implementation-plan.md).

Rules marked **(assumed)** are not settled by the planning documents or by the owner. Change them freely.

## 1. Overview

One server process, one database, one web client.

```
 phones (React PWA)
        │  HTTPS: join, admin, static files
        │  WebSocket (Socket.IO): game commands and state
        ▼
   Caddy (TLS) ──► Node server (NestJS) ──► PostgreSQL
```

A single process is enough for a group of friends, and it makes ordering game commands simple. Running several instances would need a shared Socket.IO adapter and distributed locking; neither is planned.

## 2. Stack

| Part | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript everywhere | Client and server share message types |
| Repository | pnpm workspaces | Three packages, no extra build system |
| Client | React + Vite, `vite-plugin-pwa` | Static build served by the server |
| Server | NestJS + Socket.IO | As proposed in the requirements |
| Database | PostgreSQL + Drizzle ORM | SQL migrations, partial indexes and check constraints |
| Validation | Zod, in the shared package | One schema for both ends and for card files |
| Passwords | argon2id | Admin and room passwords |
| Tests | Vitest, Playwright | Unit, integration and multi-phone flows |
| Deployment | Docker Compose | Same setup locally and on the host |

```
apps/server/          NestJS: http, realtime, game, cards, auth, db
apps/web/             React client
packages/shared/      message types and Zod schemas
packages/game-engine/ pure turn and vote rules, no I/O
cards/                one JSON file per category
```

## 3. Server layers

1. **Transport** (HTTP controllers, Socket.IO gateway): authenticates, validates input, calls the game service.
2. **Game service**: runs one command at a time per game, loads state, calls the engine, saves the result in one transaction, then broadcasts.
3. **Game engine**: a pure function, `(state, command, now) → (new state, effects) | error`. Effects are things like "deal a card". All rules live here, so they can be tested without a database or sockets.
4. **Repositories**: database access, including card selection.

PostgreSQL holds all game state. Memory holds only per-game command queues, socket mappings and timers, all of which can be rebuilt.

### Concurrency

- Commands for one game are processed strictly in sequence.
- Turn commands carry the `gameCardId` they refer to. A command for a card that is no longer current is rejected, which covers double taps and late votes.
- The server broadcasts only after the transaction commits.

## 4. Game states

```
lobby ──start──► running ◄──resume── paused
                   │  └────pause──────► ▲
                   │ no card left
                   ▼
               exhausted ──enable repetition──► running
any state ──end──► ended
```

A running turn is either **awaiting action** or **voting**.

## 5. Turn rules

- Starting needs at least 2 players. The first in the queue starts.
- **PRZEKAŻ**: the active player picks anyone but themselves, including a disconnected player. The card is closed as `passed`, with the active player recorded as having played it. The turn moves to the next player in the queue and a new card is dealt.
- The next active player is the next connected one in queue order. Disconnected players are passed over and keep their place.
- Late joiners are appended to the queue.

### Skip vote

- **POMIŃ** opens a vote. Eligible voters are the players connected at that moment, except the active player. With no eligible voter the request is refused.
- Required agreements: the configured threshold, capped at the number of eligible voters.
- Enough agreements: the card is closed as `skipped`, and the same player gets a new card.
- The vote fails when everyone eligible has answered without reaching the threshold, when it can no longer be reached, or after 1 minutes, admmin have a option to close all "hanging" votes and mark them as dissmised.
- The vote also fails when someone presses **VETO**, but each players should have limited usage.
- After a failed vote the same player keeps the card and must pass it. **POMIŃ** is disabled for that card.
- **PRZEKAŻ** is disabled while a vote is open.

### Disconnection

- An active player has 10 seconds to reconnect. After that the card is closed as `abandoned`, any open vote is cancelled, and the next player gets a new card.
- An abandoned card does not count as received or skipped, and is not dealt again unless repetition is on.
- If nobody is connected, the game pauses.
- Pausing cancels an open vote; the player may request it again after resuming.
- After a server restart, running games come back as `paused` for the administrator to resume.

## 6. Joining and identity

1. The client opens `/dolacz/<code>` from a link, QR code, or typed code.
2. The server checks that the code exists and has not expired, and the room password if set.
3. The player enters a username. The server returns the avatars already used with that name.
4. The player picks one of those, or **new** and an unused avatar.
5. The server creates or reuses the person, adds them to the game, and returns a session token kept in `localStorage`.

- The short code is the invitation itself, so typed codes expire together with links and QR codes (10 minutes). Expiry affects only new joins; players already in the room stay.
- A refresh reuses the session token and skips steps 1 to 4.
- Without the token (new phone, cleared storage), picking the same name and avatar reclaims the seat only if that seat is disconnected. The old token stops working.
- Names are compared after trimming, collapsing spaces, Unicode NFC and lowercasing. Polish letters stay distinct.
- Name plus avatar is not proof of identity: someone else can choose it. This is accepted for a friends' game.
- Join and login attempts are rate limited.

### Administrator

The administrator signs in (HTTP-only session cookie), creates a game, then joins it as a normal player. Admin commands are authorised by the admin session, never by anything the player client claims. Admins are inserted with a small command-line script that hashes the password.

## 7. Protocol

HTTP:

| Method and path | Purpose |
| --- | --- |
| `POST /api/admin/login`, `POST /api/admin/logout` | Admin session |
| `GET /api/categories` | List categories (admin) |
| `POST /api/games` | Create a game (admin) |
| `GET /api/invites/:code` | Room name, password required or not |
| `POST /api/invites/:code/identities` | Avatars used with a username (needs room password if set) |
| `POST /api/invites/:code/join` | Join, returns the session token |

Socket commands (client to server), each answered with success or an error code:

| Command | Sender |
| --- | --- |
| `turn:pass {gameCardId, toGamePlayerId}` | active player |
| `skip:request {gameCardId}` | active player |
| `skip:answer {voteId, answer}` | eligible voter |
| `invite:create` | any player |
| `game:start`, `game:pause`, `game:resume`, `game:end` | admin |
| `queue:reorder {gamePlayerIds}` | admin, in the lobby |
| `game:enableRepetition` | admin |

Server to client: a single `room:state` event containing a full snapshot.

```ts
type RoomState = {
  version: number;               // client ignores older snapshots
  status: 'lobby' | 'running' | 'paused' | 'exhausted' | 'ended';
  players: { id: string; name: string; avatar: string; connected: boolean;
             isAdmin: boolean; received: number; skipped: number }[]; // queue order
  activePlayerId: string | null;
  card: { gameCardId: string; text: string; category: string } | null;
  vote: { id: string; deadline: string; pendingPlayerIds: string[] } | null;
  canSkip: boolean;
};
```

Rooms are small, so sending everything on each change costs little and removes a whole class of synchronisation bugs. The snapshot is also what a reconnecting client receives.

## 8. Client

Screens: join, avatar choice, lobby, game, admin login, create game. Popups: recipient selector, skip vote, ranking, settings (invitation and QR).

- The screen is derived from `RoomState`; the client makes no rule decisions.
- Buttons are disabled while a command is in flight. No optimistic updates.
- Connection states are shown: **Łączenie…**, **Rozłączono**, **Ponowne łączenie…**.
- The active player is shown with a border and a text label, not colour alone.
- All Polish strings live in one file.

### Phone behaviour that affects the rules

A locked phone or a backgrounded browser usually drops the WebSocket, mostly on iOS.

- Request a Screen Wake Lock on the game screen where the browser supports it.
- Reconnect on `visibilitychange`.
- Socket.IO's default heartbeat (25 s interval, 20 s timeout) notices a silent disconnect far too slowly for a 10-second rule. Start with about 5 s and 5 s, and tune on real phones. The 10 seconds begin when the server notices.

The PWA provides a manifest and icons only. The game needs a connection, so there is no offline mode.

## 9. Deployment

The host runs only when a game is planned, but card history and identities must survive between sessions.

- One small EC2 instance running Docker Compose: Caddy, server, PostgreSQL.
- **Stop** the instance between games; do not terminate it. The disk persists and still costs a little.
- The public IP changes after a stop unless reserved, and a reserved address is billed while idle. Updating a DNS record at boot avoids this.
- HTTPS is required (Wake Lock and PWA features depend on it). Caddy obtains certificates for the domain.
- Run `pg_dump` to S3 (or download it) before stopping.
- Check current AWS pricing before committing. If you have a home server, running the same Compose file behind a tunnel is an alternative.
