-- Phase 1, migration 1: the initial schema (docs/database.md).
-- Applied in order by `pnpm --filter @cardgame/server db:migrate`.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Administrators (inserted by the admin:create script)
CREATE TABLE IF NOT EXISTS admins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash text PRIMARY KEY,
  admin_id   uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

-- People
CREATE TABLE IF NOT EXISTS players (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  name_normalized text NOT NULL,
  avatar_key      text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name_normalized, avatar_key)
);

-- Cards
CREATE TABLE IF NOT EXISTS categories (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name   text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS cards (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text NOT NULL UNIQUE,            -- "id" in the JSON file
  category_id uuid NOT NULL REFERENCES categories(id),
  text        text NOT NULL,
  active      boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS cards_category_idx ON cards (category_id) WHERE active;

-- Games
CREATE TABLE IF NOT EXISTS games (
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

CREATE TABLE IF NOT EXISTS game_categories (
  game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES categories(id),
  PRIMARY KEY (game_id, category_id)
);

CREATE TABLE IF NOT EXISTS game_players (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id            uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id          uuid NOT NULL REFERENCES players(id),
  session_token_hash text NOT NULL UNIQUE,
  queue_position     int  NOT NULL,
  is_admin           boolean NOT NULL DEFAULT false,
  joined_at          timestamptz NOT NULL DEFAULT now(),
  disconnected_at    timestamptz,               -- NULL while connected
  UNIQUE (game_id, player_id),
  UNIQUE (game_id, queue_position)
);

CREATE TABLE IF NOT EXISTS invites (
  code       text PRIMARY KEY,                  -- short, random, no look-alike characters
  game_id    uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  created_by uuid REFERENCES game_players(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

-- Play
CREATE TABLE IF NOT EXISTS game_cards (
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
CREATE UNIQUE INDEX IF NOT EXISTS one_open_card ON game_cards (game_id) WHERE outcome IS NULL;

CREATE TABLE IF NOT EXISTS card_views (
  game_card_id uuid NOT NULL REFERENCES game_cards(id) ON DELETE CASCADE,
  player_id    uuid NOT NULL REFERENCES players(id),
  card_id      uuid NOT NULL REFERENCES cards(id),
  game_id      uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  seen_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (game_card_id, player_id)
);
CREATE INDEX IF NOT EXISTS card_views_lookup ON card_views (card_id, player_id);

CREATE TABLE IF NOT EXISTS skip_votes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_card_id uuid NOT NULL REFERENCES game_cards(id) ON DELETE CASCADE,
  required     int  NOT NULL CHECK (required >= 1),
  opened_at    timestamptz NOT NULL DEFAULT now(),
  deadline_at  timestamptz NOT NULL,
  result       text CHECK (result IN ('passed','failed','cancelled'))
);
-- one vote per dealt card; a cancelled one may be repeated
CREATE UNIQUE INDEX IF NOT EXISTS one_vote_per_card ON skip_votes (game_card_id)
  WHERE result IS DISTINCT FROM 'cancelled';

CREATE TABLE IF NOT EXISTS skip_ballots (
  vote_id        uuid NOT NULL REFERENCES skip_votes(id) ON DELETE CASCADE,
  game_player_id uuid NOT NULL REFERENCES game_players(id),
  answer         text CHECK (answer IN ('agree','disagree','dismiss')),
  answered_at    timestamptz,
  PRIMARY KEY (vote_id, game_player_id)      -- rows created when the vote opens
);