/**
 * `cards:import` — import `cards/*.json` into PostgreSQL.
 *
 * Validates every file first (a duplicate id or empty text rejects the whole
 * import), then applies the plan in one transaction: upsert by external id,
 * deactivate cards/categories missing from the files, never delete.
 *
 * Run with: pnpm --filter @cardgame/server cards:import
 */
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { cards, categories } from '../db/schema';
import { createDb, createPool, databaseUrl } from '../db/db';
import { buildImportPlan, categoryNameFromFile, parseCategory, type ParsedCategory } from '../cards/importLogic';

const CARDS_DIR = resolve(__dirname, '..', '..', '..', 'cards');

export async function importCards(
  pool = createPool(databaseUrl()),
  dir: string = CARDS_DIR,
): Promise<{ plan: ReturnType<typeof buildImportPlan> }> {
  const db = createDb(pool);

  // 1. Validate every file before touching the database.
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  // An empty folder (wrong path, failed download) would deactivate every card.
  if (files.length === 0) throw new Error(`Brak plików .json w ${dir}.`);
  const proposed: ParsedCategory[] = [];
  const seenIds = new Set<string>();
  for (const file of files) {
    const raw = await readFile(resolve(dir, file), 'utf8');
    const category = parseCategory(JSON.parse(raw), categoryNameFromFile(file));
    for (const card of category.cards) {
      if (seenIds.has(card.id)) throw new Error(`Duplikat id „${card.id}” (plik ${file}).`);
      seenIds.add(card.id);
    }
    proposed.push(category);
  }

  // 2. Load current state.
  const current = new Map<string, { name: string; active: boolean; cards: Map<string, { text: string; active: boolean }> }>();
  const categoryRows = await db.select().from(categories);
  for (const row of categoryRows) {
    current.set(row.name, { name: row.name, active: row.active, cards: new Map() });
  }
  const cardRows = await db.select().from(cards);
  for (const row of cardRows) {
    const catName = categoryRows.find((c) => c.id === row.categoryId)?.name;
    if (!catName) continue;
    const state = current.get(catName)!;
    state.cards.set(row.externalId, { text: row.text, active: row.active });
  }

  const plan = buildImportPlan(current, proposed);

  // 3. Apply in one transaction.
  await db.transaction(async (tx) => {
    for (const name of plan.categoryUpserts) {
      await tx
        .insert(categories)
        .values({ name, active: true })
        .onConflictDoUpdate({ target: categories.name, set: { active: true } });
    }
    for (const name of plan.categoryDeactivates) {
      await tx.update(categories).set({ active: false }).where(eq(categories.name, name));
    }
    for (const op of plan.cardOps) {
      const inserted = await tx
        .insert(categories)
        .values({ name: op.categoryName, active: true })
        .onConflictDoUpdate({ target: categories.name, set: { active: true } })
        .returning({ id: categories.id });
      const categoryId = inserted[0]!.id;
      await tx
        .insert(cards)
        .values({ externalId: op.externalId, categoryId, text: op.text, active: true })
        .onConflictDoUpdate({
          target: cards.externalId,
          set: { categoryId, text: op.text, active: true },
        });
    }
    for (const de of plan.cardDeactivates) {
      const row = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.name, de.categoryName));
      const categoryId = row[0]?.id;
      if (!categoryId) continue;
      await tx
        .update(cards)
        .set({ active: false })
        .where(and(eq(cards.externalId, de.externalId), eq(cards.categoryId, categoryId)));
    }
  });

  return { plan };
}

if (require.main === module) {
  importCards()
    .then(({ plan }) => {
      const summary = [
        `kategorie aktywowane: ${plan.categoryUpserts.length}`,
        `kategorie dezaktywowane: ${plan.categoryDeactivates.length}`,
        `karty zapisane: ${plan.cardOps.length}`,
        `karty dezaktywowane: ${plan.cardDeactivates.length}`,
      ];
      console.log(`Import ukończony — ${summary.join(', ')}.`);
      process.exit(0);
    })
    .catch((err: Error) => {
      console.error(`Błąd importu: ${err.message}`);
      process.exit(1);
    });
}