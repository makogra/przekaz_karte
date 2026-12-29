# Database schema

PostgreSQL. Status: proposal. Related: [architecture.md](architecture.md).

## Terms

- **player**: a person across games, identified by name and avatar.
- **game_player**: that person's seat in one game.
- **game_card**: one dealing of a card in a game.
- **card_view**: a person having seen a dealt card.

## Schema

```sql
-- Administrators (inserted by a script)
CREATE TABLE admins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
  token_hash text PRIMARY KEY,
  admin_id   uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

-- People
CREATE TABLE players (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  name_normalized text NOT NULL,
  avatar_key      text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name_normalized, avatar_key)
);

-- Cards
CREATE TABLE categories (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name   text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE cards (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text NOT NULL UNIQUE,          -- "id" in the JSON file
  category_id uuid NOT NULL REFERENCES categories(id),
  text        text NOT NULL,
  active      boolean NOT NULL DEFAULT true
);
CREATE INDEX cards_category_idx ON cards (category_id) WHERE active;

-- Games
CREATE TABLE games (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id           uuid NOT NULL REFERENCES admins(id),
  name               text NOT NULL,
  password_hash      text,
  status             text NOT NULL DEFAULT 'lobby'
                     CHECK (status IN ('lobby','running','paused','exhausted','ended')),
  queue_mode         text NOT NULL DEFAULT 'join'
                     CHECK (queue_mode IN ('join','custom')),
  skip_threshold     int  NOT NULL DEFAULT 1 CHECK (skip_threshold >= 1),
  voter_rule         text NOT NULL DEFAULT 'all_except_active'
                     CHECK (voter_rule IN ('all_except_active')),
  repetition_enabled boolean NOT NULL DEFAULT false,
  state_version      bigint  NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  started_at         timestamptz,
  ended_at           timestamptz
);

CREATE TABLE game_categories (
  game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id),
  PRIMARY KEY (game_id, category_id)
);

CREATE TABLE game_players (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id            uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id          uuid NOT NULL REFERENCES players(id),
  session_token_hash text NOT NULL UNIQUE,
  queue_position     int  NOT NULL,
  is_admin           boolean NOT NULL DEFAULT false,
  joined_at          timestamptz NOT NULL DEFAULT now(),
  disconnected_at    timestamptz,            -- NULL while connected
  UNIQUE (game_id, player_id),
  UNIQUE (game_id, queue_position) DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE games
  ADD COLUMN active_game_player_id uuid REFERENCES game_players(id);

CREATE TABLE invites (
  code       text PRIMARY KEY,               -- short, random, no look-alike characters
  game_id    uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  created_by uuid REFERENCES game_players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

-- Play
CREATE TABLE game_cards (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id               uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  card_id               uuid NOT NULL REFERENCES cards(id),
  seq                   int  NOT NULL,
  active_game_player_id uuid NOT NULL REFERENCES game_players(id),
  dealt_at              timestamptz NOT NULL DEFAULT now(),
  outcome               text CHECK (outcome IN ('passed','skipped','abandoned')),
  played_by_id          uuid REFERENCES game_players(id),
  passed_to_id          uuid REFERENCES game_players(id),
  resolved_at           timestamptz,
  UNIQUE (game_id, seq),
  CHECK ((outcome IS NOT DISTINCT FROM 'passed') =
         (played_by_id IS NOT NULL AND passed_to_id IS NOT NULL)),
  CHECK (passed_to_id IS DISTINCT FROM played_by_id OR passed_to_id IS NULL)
);
-- at most one open card per game
CREATE UNIQUE INDEX one_open_card ON game_cards (game_id) WHERE outcome IS NULL;

CREATE TABLE card_views (
  game_card_id uuid NOT NULL REFERENCES game_cards(id) ON DELETE CASCADE,
  player_id    uuid NOT NULL REFERENCES players(id),
  card_id      uuid NOT NULL REFERENCES cards(id),
  game_id      uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  seen_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_card_id, player_id)
);
CREATE INDEX card_views_lookup ON card_views (card_id, player_id);

CREATE TABLE skip_votes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_card_id uuid NOT NULL REFERENCES game_cards(id) ON DELETE CASCADE,
  required     int  NOT NULL CHECK (required >= 1),
  opened_at    timestamptz NOT NULL DEFAULT now(),
  deadline_at  timestamptz NOT NULL,
  result       text CHECK (result IN ('passed','failed','cancelled'))
);
-- one vote per dealt card; a cancelled one may be repeated
CREATE UNIQUE INDEX one_vote_per_card ON skip_votes (game_card_id)
  WHERE result IS DISTINCT FROM 'cancelled';

CREATE TABLE skip_ballots (
  vote_id        uuid NOT NULL REFERENCES skip_votes(id) ON DELETE CASCADE,
  game_player_id uuid NOT NULL REFERENCES game_players(id),
  answer         text CHECK (answer IN ('agree','disagree','dismiss')),
  answered_at    timestamptz,
  PRIMARY KEY (vote_id, game_player_id)      -- rows created when the vote opens
);
```

## Leaderboard

Counts are derived from `game_cards`, so there are no counters that can drift.

```sql
SELECT gp.id,
       count(*) FILTER (WHERE gc.outcome = 'passed'  AND gc.passed_to_id = gp.id)          AS received,
       count(*) FILTER (WHERE gc.outcome = 'skipped' AND gc.active_game_player_id = gp.id) AS skipped
FROM game_players gp
LEFT JOIN game_cards gc ON gc.game_id = gp.game_id
WHERE gp.game_id = $1
GROUP BY gp.id
ORDER BY gp.queue_position;
```

## Card selection

Without repetition: unused cards, fewest people in this group having seen them, random among ties.

```sql
SELECT c.id
FROM cards c
JOIN categories cat     ON cat.id = c.category_id AND cat.active
JOIN game_categories gk ON gk.category_id = c.category_id AND gk.game_id = $1
LEFT JOIN card_views v  ON v.card_id = c.id
                       AND v.game_id <> $1
                       AND v.player_id IN (SELECT player_id FROM game_players WHERE game_id = $1)
WHERE c.active
  AND NOT EXISTS (SELECT 1 FROM game_cards x WHERE x.game_id = $1 AND x.card_id = c.id)
GROUP BY c.id
ORDER BY count(DISTINCT v.player_id), random()
LIMIT 1;
```

No row means the pool is exhausted. With repetition enabled, drop the `NOT EXISTS`, exclude the card just closed (unless it is the only one), and order first by times dealt in this game, then by the oldest last dealing, then as above.

## Views

- When a card is dealt, insert a view for every connected player.
- When a player joins or reconnects, insert a view for the open card.
- Use `ON CONFLICT DO NOTHING`.

## Card files

`cards/<category name>.json`, for example `cards/Znajomi.json`. The file name is the category name.

```json
[
  { "id": "znajomi-001", "text": ", która najszybciej zgubiłaby się w obcym mieście" }
]
```

The fields `id` and `text` are **assumed** sufficient for the first version.

The `text` of every card **completes the fixed sentence „Przekaż kartę osobie"** — it is not a full sentence on its own and must not contain that phrase. The client renders the card as `"Przekaż kartę osobie" + text`. Each card reads as a relative clause or dangling phrase describing the recipient, e.g. `", która najdłużej rozmawia przez telefon"` or `" z najbardziej niszowym hobby"`. All text is in Polish.

Import rules:

- Validate every file first; a duplicate `id` or empty text rejects the whole import.
- Upsert by `id`, so editing text or moving a card keeps its history.
- Cards and categories missing from the files are set `active = false`, never deleted.
- Renaming a file creates a new category and moves its cards there. Games already created keep the old category and lose those cards, so do not import during a game.

## Not enforced by the schema

The application must ensure that referenced seats belong to the same game, that the recipient of a pass is valid, and that only listed voters answer.
