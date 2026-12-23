/** Characters baked into the pooled damage-number glyph atlas. */
export const DAMAGE_GLYPH_CHARS = '0123456789!+- ';

/** One exclamation per crit tier, capped so high tiers stay legible (matches the old BitmapText path). */
export const DAMAGE_CRIT_SUFFIX_MAX = 6;

const MAX_DIGITS = 16;
export const MAX_DAMAGE_TEXT_GLYPHS = MAX_DIGITS + DAMAGE_CRIT_SUFFIX_MAX;

const ASCII_ZERO = 48;
const ASCII_BANG = 33;

/**
 * Writes the glyph character codes for one damage number into `out`
 * (digits first, then the crit exclamation suffix). Returns the glyph count.
 * Allocation-free so the render loop can format every pooled number per frame.
 */
export function writeDamageGlyphs(
  value: number,
  isCrit: boolean,
  critTier: number,
  out: Int32Array,
): number {
  const maxOut = Math.min(out.length, MAX_DAMAGE_TEXT_GLYPHS);
  let count = 0;
  let v = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

  if (v === 0) {
    out[count++] = ASCII_ZERO;
  } else {
    // Extract least-significant digits into the scratch buffer, then reverse in place.
    const start = count;
    do {
      out[count++] = ASCII_ZERO + (v % 10);
      v = Math.floor(v / 10);
    } while (v > 0 && count - start < MAX_DIGITS);
    for (let i = start, j = count - 1; i < j; i++, j--) {
      const tmp = out[i]!;
      out[i] = out[j]!;
      out[j] = tmp;
    }
  }

  if (isCrit) {
    const tier = Math.max(1, Math.min(Math.round(critTier) || 1, DAMAGE_CRIT_SUFFIX_MAX));
    for (let i = 0; i < tier && count < maxOut; i++) out[count++] = ASCII_BANG;
  }

  return count;
}

/**
 * Centers a glyph run around x = 0: fills `outPenX` with each glyph's pen
 * offset from center and returns the total advance width.
 */
export function layoutGlyphRun(
  codes: Int32Array,
  count: number,
  advances: Float32Array,
  outPenX: Float32Array,
): number {
  let total = 0;
  for (let i = 0; i < count; i++) {
    const code = codes[i]!;
    total += code < advances.length ? advances[code]! : 0;
  }
  let pen = -total * 0.5;
  for (let i = 0; i < count; i++) {
    outPenX[i] = pen;
    const code = codes[i]!;
    if (code < advances.length) pen += advances[code]!;
  }
  return total;
}
