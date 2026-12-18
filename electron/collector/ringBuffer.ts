/** 固定容量的内存环形缓冲：写入只进内存，由网关按批事务落库。 */
export class RingBuffer<T> {
  private readonly items: Array<T | undefined>;
  private head = 0;
  private count = 0;
  private droppedCount = 0;

  constructor(readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('RingBuffer capacity must be a positive integer');
    }
    this.items = new Array<T | undefined>(capacity);
  }

  get size(): number {
    return this.count;
  }

  get dropped(): number {
    return this.droppedCount;
  }

  push(item: T): void {
    if (this.count === this.capacity) {
      this.items[this.head] = item;
      this.head = (this.head + 1) % this.capacity;
      this.droppedCount += 1;
      return;
    }
    this.items[(this.head + this.count) % this.capacity] = item;
    this.count += 1;
  }

  /** 取出全部元素并清空缓冲（保持原有入队顺序）。 */
  drain(): T[] {
    const out: T[] = [];
    for (let i = 0; i < this.count; i += 1) {
      const item = this.items[(this.head + i) % this.capacity];
      if (item !== undefined) out.push(item);
    }
    this.items.fill(undefined);
    this.head = 0;
    this.count = 0;
    return out;
  }

  /** 删除满足条件的元素，返回删除数量。 */
  removeWhere(predicate: (item: T) => boolean): number {
    const remaining: T[] = [];
    let removed = 0;
    for (let i = 0; i < this.count; i += 1) {
      const item = this.items[(this.head + i) % this.capacity];
      if (item === undefined) continue;
      if (predicate(item)) removed += 1;
      else remaining.push(item);
    }
    this.items.fill(undefined);
    this.head = 0;
    this.count = remaining.length;
    remaining.forEach((item, index) => {
      this.items[index] = item;
    });
    return removed;
  }

  clear(): void {
    this.items.fill(undefined);
    this.head = 0;
    this.count = 0;
  }
}
