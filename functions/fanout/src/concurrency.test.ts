/**
 * Slicing and bounded-concurrency helper coverage.
 */

import { describe, expect, it } from 'vitest';
import { chunked, forEachWithConcurrency } from './concurrency.js';

/** Resolves after the given number of macrotask turns. */
const yieldTurns = async (turns: number): Promise<void> => {
  for (let i = 0; i < turns; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

describe('chunked', () => {
  it('splits into consecutive slices with a short last slice', () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('returns no slices for an empty list', () => {
    expect(chunked([], 100)).toEqual([]);
  });

  it('returns one slice when the list fits', () => {
    expect(chunked(['a', 'b'], 100)).toEqual([['a', 'b']]);
  });
});

describe('forEachWithConcurrency', () => {
  it('never runs more than the limit at once', async () => {
    let inFlight = 0;
    let peak = 0;
    const seen: number[] = [];

    await forEachWithConcurrency([1, 2, 3, 4, 5, 6, 7, 8], 3, async (item) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await yieldTurns(2);
      seen.push(item);
      inFlight -= 1;
    });

    expect(peak).toBe(3);
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('runs everything when the list is shorter than the limit', async () => {
    const seen: string[] = [];
    await forEachWithConcurrency(['x', 'y'], 10, async (item) => {
      seen.push(item);
    });
    expect(seen).toEqual(['x', 'y']);
  });

  it('does nothing for an empty list', async () => {
    const fn = async (): Promise<void> => {
      throw new Error('should not run');
    };
    await expect(forEachWithConcurrency([], 5, fn)).resolves.toBeUndefined();
  });

  it('stops starting new items after a failure and rethrows the first error', async () => {
    const started: number[] = [];
    const failure = new Error('boom');

    await expect(
      forEachWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (item) => {
        started.push(item);
        await yieldTurns(1);
        if (item === 1) throw failure;
      }),
    ).rejects.toBe(failure);

    expect(started.length).toBeLessThan(6);
  });
});
