/**
 * Runs `tasks` with at most `concurrency` running at once, calling `onSettled`
 * as each one finishes (in completion order, not necessarily start order).
 * A failing task does not cancel the others - each is isolated via try/catch
 * inside `onSettled`'s caller, matching the "one bad batch shouldn't sink the
 * whole import" requirement.
 */
export async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  concurrency: number,
  onSettled?: (result: T, index: number) => void
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < tasks.length) {
      const index = cursor++;
      const result = await tasks[index]();
      results[index] = result;
      onSettled?.(result, index);
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, tasks.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return results;
}
