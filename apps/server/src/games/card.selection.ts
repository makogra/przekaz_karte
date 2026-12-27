import type { Pool } from 'pg';

/**
 * Card selection (docs/database.md §"Card selection"): without repetition pick
 * an unused, enabled card in the game's categories that the fewest players in
 * this group have seen across earlier games (random among ties). Returns null
 * when the pool is exhausted.
 */
export async function selectCard(
  pool: Pool,
  gameId: string,
  opts: { excludeCardId?: string; repetition?: boolean } = {},
): Promise<string | null> {
  const exclude = opts.excludeCardId ?? null;

  if (opts.repetition) {
    const { rows } = await pool.query(
      `
      SELECT c.id
      FROM cards c
      JOIN categories cat     ON cat.id = c.category_id AND cat.active
      JOIN game_categories gk ON gk.category_id = c.category_id AND gk.game_id = $1
      LEFT JOIN card_views v  ON v.card_id = c.id
                             AND v.game_id <> $1
                             AND v.player_id IN (SELECT player_id FROM game_players WHERE game_id = $1)
      LEFT JOIN (
        SELECT card_id,
               count(*) AS dealt_in_game,
               max(dealt_at) AS last_dealt
        FROM game_cards WHERE game_id = $1 GROUP BY card_id
      ) d ON d.card_id = c.id
      WHERE c.active
        AND ($2::uuid IS NULL OR c.id <> $2)
      GROUP BY c.id, d.dealt_in_game, d.last_dealt
      ORDER BY d.dealt_in_game NULLS FIRST,
               d.last_dealt NULLS LAST,
               count(DISTINCT v.player_id),
               random()
      LIMIT 1
      `,
      [gameId, exclude],
    );
    return rows[0]?.id ?? null;
  }

  const { rows } = await pool.query(
    `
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
    LIMIT 1
    `,
    [gameId],
  );
  return rows[0]?.id ?? null;
}