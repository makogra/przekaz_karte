import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildImportPlan,
  categoryNameFromFile,
  CurrentCategory,
  parseCategory,
} from './importLogic';

function cat(
  name: string,
  cards: Record<string, { text: string; active?: boolean }>,
  active = true,
): CurrentCategory {
  const map = new Map<string, { text: string; active: boolean }>();
  for (const [id, c] of Object.entries(cards)) {
    map.set(id, { text: c.text, active: c.active ?? true });
  }
  return { name, active, cards: map };
}

let empty: Map<string, CurrentCategory>;
beforeEach(() => {
  empty = new Map();
});

describe('parseCategory', () => {
  it('parses a valid file and derives the category from the file name', () => {
    const parsed = parseCategory([{ id: 'znajomi-001', text: 'Pytanie?' }], 'Znajomi');
    expect(parsed.name).toBe('Znajomi');
    expect(parsed.cards).toHaveLength(1);
    expect(categoryNameFromFile('Znajomi.json')).toBe('Znajomi');
  });

  it('rejects a file with a duplicate id', () => {
    const data = [
      { id: 'x-1', text: 'A' },
      { id: 'x-1', text: 'B' },
    ];
    expect(() => parseCategory(data, 'X')).toThrow();
  });

  it('rejects a file with empty card text', () => {
    const data = [{ id: 'x-1', text: '   ' }];
    expect(() => parseCategory(data, 'X')).toThrow();
  });
});

describe('buildImportPlan (idempotency / id stability)', () => {
  it('produces no operations when importing an unchanged file (importing twice changes nothing)', () => {
    const current = new Map([['Znajomi', cat('Znajomi', { 'z-1': { text: 'Pytanie?' } })]]);
    const proposed = parseCategory([{ id: 'z-1', text: 'Pytanie?' }], 'Znajomi');
    const plan = buildImportPlan(current, [proposed]);
    expect(plan.categoryUpserts).toEqual([]);
    expect(plan.categoryDeactivates).toEqual([]);
    expect(plan.cardOps).toEqual([]);
    expect(plan.cardDeactivates).toEqual([]);
  });

  it('keeps a card id when its text is edited', () => {
    const current = new Map([['Znajomi', cat('Znajomi', { 'z-1': { text: 'Stara treść' } })]]);
    const proposed = parseCategory([{ id: 'z-1', text: 'Nowa treść' }], 'Znajomi');
    const plan = buildImportPlan(current, [proposed]);
    expect(plan.cardOps).toEqual([
      { categoryName: 'Znajomi', externalId: 'z-1', text: 'Nowa treść', mode: 'update' },
    ]);
  });

  it('creates new categories and cards that are not present yet', () => {
    const plan = buildImportPlan(empty, [
      parseCategory([{ id: 'n-1', text: 'Nowa?' }], 'Nowa'),
    ]);
    expect(plan.categoryUpserts).toEqual(['Nowa']);
    expect(plan.cardOps).toEqual([
      { categoryName: 'Nowa', externalId: 'n-1', text: 'Nowa?', mode: 'create' },
    ]);
  });

  it('deactivates (does not delete) cards missing from a still-present category', () => {
    const current = new Map([
      ['Znajomi', cat('Znajomi', {
        'keep': { text: 'Zostaje' },
        'gone': { text: 'Znika' },
      })],
    ]);
    const plan = buildImportPlan(current, [
      parseCategory([{ id: 'keep', text: 'Zostaje' }], 'Znajomi'),
    ]);
    expect(plan.cardDeactivates).toEqual([{ categoryName: 'Znajomi', externalId: 'gone' }]);
    expect(plan.cardOps).toEqual([]);
  });

  it('deactivates a whole category that is missing from the files', () => {
    const current = new Map([['Stara', cat('Stara', { 's-1': { text: 'X' } })]]);
    const plan = buildImportPlan(current, [
      parseCategory([{ id: 'n-1', text: 'Y' }], 'Nowa'),
    ]);
    expect(plan.categoryDeactivates).toEqual(['Stara']);
  });
});