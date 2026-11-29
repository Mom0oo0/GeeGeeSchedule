/** sat(x, k) = x / (x + k): strictly increasing, 0 at x = 0, 0.5 at x = k, bounded below 1. */
export function saturate(x: number, k: number): number {
  return x <= 0 ? 0 : x / (x + k);
}
