import { describe, expect, it } from 'vitest';
import { normalizeName, avatarOptions, isAvatarKey } from './identity';

describe('identity normalisation', () => {
  it('trims and collapses whitespace and lowercases', () => {
    expect(normalizeName('  Jan   Kowalski  ')).toBe('jan kowalski');
  });

  it('keeps Polish diacritics distinct (no aggressive folding)', () => {
    expect(normalizeName('ZÓŁĆ')).toBe('zółć');
    expect(normalizeName('zolc')).not.toBe('zółć');
  });

  it('normalises Unicode NFC', () => {
    expect(normalizeName('e\u0301')).toBe('é');
  });
});

describe('avatar options', () => {
  it('offers a fixed set of keys and validates membership', () => {
    const options = avatarOptions();
    expect(options.length).toBeGreaterThan(0);
    expect(isAvatarKey(options[0]!)).toBe(true);
    expect(isAvatarKey('nope')).toBe(false);
  });
});