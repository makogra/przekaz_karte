/**
 * Pure card-import logic: parsing/validation of category card files and diffing
 * the current database state against the proposed files. Kept free of I/O so it
 * is unit-testable (docs/database.md §"Card files", docs/implementation-plan.md
 * Phase 1).
 */
import type { CardFile, CategoryCards } from '@cardgame/shared';
import { CategoryCardsSchema } from '@cardgame/shared';

export class CardImportError extends Error {}

export interface ParsedCategory {
  /** Category name from the file name (minus `.json`). */
  name: string;
  cards: CardFile[];
}

/** Current state of one category in the database. */
export interface CurrentCategory {
  name: string;
  active: boolean;
  cards: Map<string, { text: string; active: boolean }>;
}

export interface CardOp {
  categoryName: string;
  externalId: string;
  text: string;
  mode: 'create' | 'update';
}

export interface ImportPlan {
  categoryUpserts: string[];
  categoryDeactivates: string[];
  cardOps: CardOp[];
  cardDeactivates: { categoryName: string; externalId: string }[];
}

export function categoryNameFromFile(fileName: string): string {
  return fileName.replace(/\.json$/i, '');
}

/** Validate one category file; rejects malformed JSON and duplicate ids. */
export function parseCategory(data: unknown, name: string): ParsedCategory {
  const parsed: CategoryCards = (() => {
    const result = CategoryCardsSchema.safeParse(data);
    if (!result.success) {
      throw new CardImportError(`Nieprawidłowy plik kategorii „${name}”.`);
    }
    return result.data;
  })();

  const ids = parsed.map((c) => c.id);
  if (new Set(ids).size !== ids.length) {
    throw new CardImportError(`Duplikat id w kategorii „${name}”.`);
  }
  return { name, cards: parsed };
}

/**
 * Build a plan to bring `current` to the state described by `proposed`.
 * Upsert by external id; cards/categories missing from the files are
 * deactivated, never deleted. Idempotent: when the current state already
 * matches the files, the plan is empty.
 */
export function buildImportPlan(
  current: Map<string, CurrentCategory>,
  proposed: ParsedCategory[],
): ImportPlan {
  const plan: ImportPlan = {
    categoryUpserts: [],
    categoryDeactivates: [],
    cardOps: [],
    cardDeactivates: [],
  };
  const proposedNames = new Set(proposed.map((p) => p.name));

  for (const category of proposed) {
    const existing = current.get(category.name);
    if (!existing || !existing.active) {
      plan.categoryUpserts.push(category.name);
    }
    const cat = existing ?? { name: category.name, active: true, cards: new Map() };
    for (const card of category.cards) {
      const state = cat.cards.get(card.id);
      if (!state) {
        plan.cardOps.push({ categoryName: category.name, externalId: card.id, text: card.text, mode: 'create' });
      } else if (state.active === false || state.text !== card.text) {
        plan.cardOps.push({ categoryName: category.name, externalId: card.id, text: card.text, mode: 'update' });
      }
      // else: unchanged, no op
    }
  }

  for (const cat of current.values()) {
    if (!cat.active) continue;
    if (!proposedNames.has(cat.name)) {
      plan.categoryDeactivates.push(cat.name);
      continue;
    }
    const proposedIds = new Set(proposed.find((p) => p.name === cat.name)?.cards.map((c) => c.id) ?? []);
    for (const [id, state] of cat.cards) {
      if (state.active && !proposedIds.has(id)) {
        plan.cardDeactivates.push({ categoryName: cat.name, externalId: id });
      }
    }
  }

  return plan;
}