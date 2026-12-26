# Requirements and Constraints

## Functional requirements

### Players and rooms

-   Players join a room using a link or QR code (active for some time like 10 min).
-   Players enter a username; no player account or registration is
    required.
-   A room password is optional.
-   Any player already in the room can generate an invitation QR code (also active only for some time).
-   Players may join after the game has started. They join the player
    list and are appended to the queue; they participate from the next
    suitable turn/card.
-   A browser refresh or temporary disconnection should not
    unnecessarily lose a player's place in the room or state like cards stats

### Administrator

-   Only the administrator needs to authenticate.
-   There is no admin registration or account-creation screen.
-   Admin credentials are created manually in the database before
    deployment; passwords must be stored as secure hashes.
-   The administrator can create/configure, start, pause and end a game.
-   The administrator can select card categories and configure the
    initial game rules.
-   The administrator is notified when the available card pool is
    exhausted.

### Cards and history

-   Card content is written in Polish.
-   Cards are imported from JSON files, separated by category.
-   Categories must not be hardcoded into the game logic; adding a
    category should not require application code changes.
-   Record which players have seen each card.
-   Prefer cards seen by the fewest participating players across
    previous games.
-   Do not repeat a card within the same game while unused eligible
    cards remain.
-   Repetition is disabled by default. If the pool is exhausted, notify
    the administrator and allow them to decide whether to enable
    repetition or end the game.

### Statistics

-   Track the number of cards received by each player.
-   Track the number of cards skipped by the active player.
-   Show a simple leaderboard. No points system is required for the
    first version.

## Non-functional requirements

-   Polish-language interface and content.
-   Mobile-first, responsive layout for iOS and Android browsers.
-   Fast and responsive; minimal animations and lightweight screens.
-   Real-time updates across players' devices.
-   The server is authoritative for game state, turn changes, voting and
    statistics.
-   Support players using separate mobile internet connections/networks.

## Limits and out-of-scope for the first version

-   No native iOS or Android application; use a website/PWA.
-   No player accounts, email addresses or social login.
-   No admin registration flow.
-   No complex scoring, achievements, chat, profiles or elaborate
    animations.
-   No multiple game modes in the initial release.
-   No full graphical card editor is required initially; JSON import is
    sufficient.
-   Keep the first deployment and infrastructure proportionate to a
    small friends group. Avoid unnecessary AWS complexity.

## Technical direction (provisional)

-   Frontend: React + TypeScript.
-   Backend: Node.js (NestJS is a candidate).
-   Real-time communication: WebSockets / Socket.IO.
-   Database: PostgreSQL.
-   Hosting: AWS, with the simplest practical initial deployment. I would only spin it up when i know we would play the game
-   Treat this stack as a proposal, not a hard constraint; confirm it
    during architecture design.
