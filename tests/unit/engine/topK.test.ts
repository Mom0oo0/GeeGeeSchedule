import { describe, expect, it } from 'vitest';
import { BoundedTopK } from '@/engine/solver/topK';

describe('BoundedTopK', () => {
  it('keeps the k smallest items in sorted order', () => {
    const heap = new BoundedTopK<number>(3, (a, b) => a - b);
    for (const x of [9, 4, 7, 1, 8, 2, 6]) heap.offer(x);
    expect(heap.toSortedArray()).toEqual([1, 2, 4]);
    expect(heap.peekWorst()).toBe(4);
  });

  it('rejects items that tie with the worst kept item', () => {
    const heap = new BoundedTopK<number>(1, (a, b) => a - b);
    heap.offer(5);
    expect(heap.offer(5)).toBe(false);
  });

  it('matches a full sort on random input', () => {
    let seed = 42;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
    const values = Array.from({ length: 2000 }, next);
    const heap = new BoundedTopK<number>(50, (a, b) => a - b);
    for (const v of values) heap.offer(v);
    expect(heap.toSortedArray()).toEqual([...values].sort((a, b) => a - b).slice(0, 50));
  });

  it('rejects a non-positive capacity', () => {
    expect(() => new BoundedTopK<number>(0, (a, b) => a - b)).toThrow(RangeError);
  });
});
