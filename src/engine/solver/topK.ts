/**
 * Bounded collection of the K best items under a total order, implemented as a binary max-heap
 * whose root is the worst kept item. Insertion is O(log K); memory is O(K) regardless of how many
 * schedules the search visits.
 */
export class BoundedTopK<T> {
  private readonly heap: T[] = [];
  private readonly capacity: number;
  /** Negative if a ranks better than b. Must be a total order for deterministic results. */
  private readonly compare: (a: T, b: T) => number;

  constructor(capacity: number, compare: (a: T, b: T) => number) {
    this.capacity = capacity;
    this.compare = compare;
    if (!Number.isInteger(capacity) || capacity < 1)
      throw new RangeError('capacity must be a positive integer');
  }

  get size(): number {
    return this.heap.length;
  }

  get isFull(): boolean {
    return this.heap.length >= this.capacity;
  }

  /** The worst kept item, or undefined when empty. */
  peekWorst(): T | undefined {
    return this.heap[0];
  }

  /** Returns true if the item was kept. */
  offer(item: T): boolean {
    if (!this.isFull) {
      this.heap.push(item);
      this.siftUp(this.heap.length - 1);
      return true;
    }
    if (this.compare(item, this.heap[0]!) >= 0) return false;
    this.heap[0] = item;
    this.siftDown(0);
    return true;
  }

  /** Kept items, best first. */
  toSortedArray(): T[] {
    return [...this.heap].sort(this.compare);
  }

  private siftUp(index: number): void {
    const { heap } = this;
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.compare(heap[i]!, heap[parent]!) <= 0) break;
      [heap[i], heap[parent]] = [heap[parent]!, heap[i]!];
      i = parent;
    }
  }

  private siftDown(index: number): void {
    const { heap } = this;
    const n = heap.length;
    let i = index;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let worst = i;
      if (left < n && this.compare(heap[left]!, heap[worst]!) > 0) worst = left;
      if (right < n && this.compare(heap[right]!, heap[worst]!) > 0) worst = right;
      if (worst === i) return;
      [heap[i], heap[worst]] = [heap[worst]!, heap[i]!];
      i = worst;
    }
  }
}
