/**
 * Drizzle schema for PostgreSQL. Mirrors docs/database.md so the typed queries
 * and the migration SQL stay in lock-step.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const admins = pgTable('admins', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminSessions = pgTable('admin_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  adminId: uuid('admin_id')
    .notNull()
    .references(() => admins.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const players = pgTable(
  'players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    nameNormalized: text('name_normalized').notNull(),
    avatarKey: text('avatar_key').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('players_identity_unique').on(t.nameNormalized, t.avatarKey),
  ],
);

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
});

export const cards = pgTable(
  'cards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    externalId: text('external_id').notNull().unique(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
    text: text('text').notNull(),
    active: boolean('active').notNull().default(true),
  },
  (t) => [index('cards_category_idx').on(t.categoryId).where(sql`active`)],
);

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id),
    name: text('name').notNull(),
    passwordHash: text('password_hash'),
    status: text('status')
      .notNull()
      .default('lobby')
      .$type<'lobby' | 'running' | 'paused' | 'exhausted' | 'ended'>(),
    queueMode: text('queue_mode')
      .notNull()
      .default('join')
      .$type<'join' | 'custom'>(),
    skipThreshold: integer('skip_threshold').notNull().default(1),
    voterRule: text('voter_rule').notNull().default('all_except_active'),
    repetitionEnabled: boolean('repetition_enabled').notNull().default(false),
    stateVersion: bigint('state_version', { mode: 'number' }).notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    activeGamePlayerId: uuid('active_game_player_id'),
    engineState: jsonb('engine_state'),
  },
  (t) => [
    check('games_status_check', sql`${t.status} in ('lobby','running','paused','exhausted','ended')`),
    check('games_queue_mode_check', sql`${t.queueMode} in ('join','custom')`),
    check('games_skip_threshold_check', sql`${t.skipThreshold} >= 1`),
  ],
);

export const gameCategories = pgTable(
  'game_categories',
  {
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.categoryId] })],
);

export const gamePlayers = pgTable(
  'game_players',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    sessionTokenHash: text('session_token_hash').notNull().unique(),
    queuePosition: integer('queue_position').notNull(),
    isAdmin: boolean('is_admin').notNull().default(false),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
    disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('game_players_game_player_unique').on(t.gameId, t.playerId),
    uniqueIndex('game_players_game_position_unique').on(t.gameId, t.queuePosition),
  ],
);

export const invites = pgTable('invites', {
  code: text('code').primaryKey(),
  gameId: uuid('game_id')
    .notNull()
    .references(() => games.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').references(() => gamePlayers.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

export const gameCards = pgTable(
  'game_cards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id),
    seq: integer('seq').notNull(),
    activePlayerId: uuid('active_game_player_id')
      .notNull()
      .references(() => gamePlayers.id),
    dealtAt: timestamp('dealt_at', { withTimezone: true }).defaultNow().notNull(),
    outcome: text('outcome').$type<'passed' | 'skipped' | 'abandoned'>(),
    playedById: uuid('played_by_id').references(() => gamePlayers.id),
    passedToId: uuid('passed_to_id').references(() => gamePlayers.id),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('game_cards_seq_unique').on(t.gameId, t.seq),
    uniqueIndex('one_open_card').on(t.gameId).where(sql`outcome is null`),
  ],
);

export const cardViews = pgTable(
  'card_views',
  {
    gameCardId: uuid('game_card_id')
      .notNull()
      .references(() => gameCards.id, { onDelete: 'cascade' }),
    playerId: uuid('player_id')
      .notNull()
      .references(() => players.id),
    cardId: uuid('card_id')
      .notNull()
      .references(() => cards.id),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    seenAt: timestamp('seen_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameCardId, t.playerId] }),
    index('card_views_lookup').on(t.cardId, t.playerId),
  ],
);

export const skipVotes = pgTable(
  'skip_votes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameCardId: uuid('game_card_id')
      .notNull()
      .references(() => gameCards.id, { onDelete: 'cascade' }),
    required: integer('required').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
    deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
    result: text('result').$type<'passed' | 'failed' | 'cancelled'>(),
  },
  (t) => [
    check('skip_votes_required_check', sql`${t.required} >= 1`),
    uniqueIndex('one_vote_per_card').on(t.gameCardId).where(sql`result is distinct from 'cancelled'`),
  ],
);

export const skipBallots = pgTable(
  'skip_ballots',
  {
    voteId: uuid('vote_id')
      .notNull()
      .references(() => skipVotes.id, { onDelete: 'cascade' }),
    gamePlayerId: uuid('game_player_id')
      .notNull()
      .references(() => gamePlayers.id),
    answer: text('answer').$type<'agree' | 'disagree' | 'dismiss'>(),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.voteId, t.gamePlayerId] })],
);

export type Game = typeof games.$inferSelect;
export type GamePlayer = typeof gamePlayers.$inferSelect;
export type Card = typeof cards.$inferSelect;
export type Player = typeof players.$inferSelect;