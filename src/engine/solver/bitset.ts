/**
 * Fixed-size bitsets stored as rows of a flat Uint32Array, so the conflict matrix is one allocation
 * and the search's per-depth "forbidden" sets are slices of another.
 */
export const BITS_PER_WORD = 32;

export function wordsFor(bitCount: number): number {
  return Math.max(1, Math.ceil(bitCount / BITS_PER_WORD));
}

export function setBit(words: Uint32Array, offset: number, bit: number): void {
  const i = offset + (bit >>> 5);
  words[i] = words[i]! | (1 << (bit & 31));
}

export function hasBit(words: Uint32Array, offset: number, bit: number): boolean {
  return (words[offset + (bit >>> 5)]! & (1 << (bit & 31))) !== 0;
}

/** target[tOff..] = a[aOff..] | b[bOff..] over `count` words. */
export function orInto(
  target: Uint32Array,
  tOff: number,
  a: Uint32Array,
  aOff: number,
  b: Uint32Array,
  bOff: number,
  count: number,
): void {
  for (let i = 0; i < count; i++) target[tOff + i] = a[aOff + i]! | b[bOff + i]!;
}
