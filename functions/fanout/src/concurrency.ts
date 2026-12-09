/**
 * Slicing and bounded-concurrency helpers for fan-out.
 */

/** Recipients per queued slice. A job with more recipients is split before delivery. */
export const FANOUT_CHUNK_SIZE = 100;

/** Recipients delivered in parallel within one slice. */
export const FANOUT_CONCURRENCY = 10;

/**
 * Splits a list into consecutive slices of at most `size` items.
 *
 * @param items - The list to split.
 * @param size - Maximum items per slice; must be a positive integer.
 * @returns The slices, in order. An empty list gives no slices.
 */
export const chunked = <T>(items: readonly T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }
  return chunks;
};

/**
 * Runs `fn` for every item with at most `limit` calls in flight.
 *
 * Workers pull the next item as soon as they finish one, so a slow item does
 * not hold back the rest. After the first failure no new items start, items
 * already in flight finish, and that first error is rethrown.
 *
 * @param items - The items to process.
 * @param limit - Maximum calls in flight at once; must be a positive integer.
 * @param fn - The async work for one item.
 */
export const forEachWithConcurrency = async <T>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> => {
  let next = 0;
  const state: { failure?: { error: unknown } } = {};

  const worker = async (): Promise<void> => {
    while (state.failure === undefined && next < items.length) {
      const item = items[next] as T;
      next += 1;
      try {
        await fn(item);
      } catch (error: unknown) {
        state.failure ??= { error };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  if (state.failure !== undefined) throw state.failure.error;
};
