# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Project state

This repository holds only planning documents. There is no code, package manifest, or build, lint or test tooling yet. When tooling is added, record the commands here, including how to run a single test.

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

## Scope

Build one reliable game mode first and keep it easy to extend, without turning it into a generic party-game platform. Out of scope for the first version: native apps, player accounts, scoring or achievements, chat, profiles, elaborate animations, multiple game modes, and a graphical card editor.

## Open questions

The documents do not settle these. Ask the user when a task depends on one:

- When a skip vote counts as failed if some eligible players never respond (timeout, or how disconnected players are treated).
- What happens when the next player in the queue is disconnected.
- The fields of a card object. Card history needs a way to identify a card that survives text edits.
