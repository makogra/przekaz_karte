/**
 * Identity normalisation (docs/architecture.md §6): names are compared after
 * trimming, collapsing internal whitespace, Unicode NFC normalisation and
 * lowercasing. Polish letters stay distinct (no case folding across diacritics).
 */
export function normalizeName(input: string): string {
  return input
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('pl');
}

const AVATARS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function avatarOptions(): string[] {
  return [...AVATARS];
}

export function isAvatarKey(key: string): boolean {
  return (AVATARS as readonly string[]).includes(key);
}