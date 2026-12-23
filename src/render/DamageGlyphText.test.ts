import { describe, expect, it } from 'vitest';
import {
  DAMAGE_CRIT_SUFFIX_MAX,
  DAMAGE_GLYPH_CHARS,
  MAX_DAMAGE_TEXT_GLYPHS,
  layoutGlyphRun,
  writeDamageGlyphs,
} from './DamageGlyphText';

function decode(codes: Int32Array, count: number): string {
  let out = '';
  for (let i = 0; i < count; i++) out += String.fromCharCode(codes[i]!);
  return out;
}

describe('damage glyph formatting', () => {
  it('formats values without allocation and preserves crit exclamation tiers capped at six', () => {
    const codes = new Int32Array(MAX_DAMAGE_TEXT_GLYPHS);

    let count = writeDamageGlyphs(0, false, 0, codes);
    expect(decode(codes, count)).toBe('0');

    count = writeDamageGlyphs(1234, false, 4, codes);
    expect(decode(codes, count)).toBe('1234');

    count = writeDamageGlyphs(7, true, 0, codes);
    expect(decode(codes, count)).toBe('7!');

    count = writeDamageGlyphs(90, true, 3, codes);
    expect(decode(codes, count)).toBe('90!!!');

    count = writeDamageGlyphs(5, true, 99, codes);
    expect(decode(codes, count)).toBe(`5${'!'.repeat(DAMAGE_CRIT_SUFFIX_MAX)}`);
    expect(count).toBe(1 + DAMAGE_CRIT_SUFFIX_MAX);
  });

  it('only emits characters baked into the glyph atlas', () => {
    const codes = new Int32Array(MAX_DAMAGE_TEXT_GLYPHS);
    const count = writeDamageGlyphs(98765, true, 2, codes);
    for (let i = 0; i < count; i++) {
      expect(DAMAGE_GLYPH_CHARS.includes(String.fromCharCode(codes[i]!))).toBe(true);
    }
  });

  it('centers glyph pen offsets around zero using per-glyph advances', () => {
    const advances = new Float32Array(128);
    advances[49] = 10; // '1'
    advances[50] = 8; // '2'
    advances[33] = 4; // '!'
    const codes = new Int32Array([49, 50, 33]);
    const penX = new Float32Array(3);
    const total = layoutGlyphRun(codes, 3, advances, penX);
    expect(total).toBe(22);
    expect(Array.from(penX)).toEqual([-11, -1, 7]);
  });
});
