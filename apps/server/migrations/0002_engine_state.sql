-- Phase 3, migration 2: persist the running engine state as JSON so commands
-- reconcile settings and the state survives a server restart (which returns
-- running games to `paused`, per docs/architecture.md §5).

ALTER TABLE games
  ADD COLUMN IF NOT EXISTS engine_state jsonb;

ALTER TABLE games
  ADD COLUMN IF NOT EXISTS active_game_player_id uuid REFERENCES game_players(id);