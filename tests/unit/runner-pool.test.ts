import { describe, expect, it } from 'vitest';
import { runPool } from '../../src/engine/runner.ts';

describe('runPool (B07 / G06)', () => {
  it('rejects only after the surviving lanes drained the queue', async () => {
    const done: number[] = [];
    const items = [1, 2, 3, 4];
    await expect(
      runPool(items, 2, async (item) => {
        if (item === 1) throw new Error('lane failed');
        await new Promise((resolve) => setTimeout(resolve, 10));
        done.push(item);
      }),
    ).rejects.toThrow('lane failed');
    // The lane that threw stopped; the other lane kept taking items to the end of the queue.
    expect(done.sort()).toEqual([2, 3, 4]);
  });

  it('starts at most `limit` workers and processes every item', async () => {
    let running = 0;
    let peak = 0;
    const seen: number[] = [];
    await runPool([1, 2, 3, 4, 5], 2, async (item) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      seen.push(item);
    });
    expect(peak).toBe(2);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
