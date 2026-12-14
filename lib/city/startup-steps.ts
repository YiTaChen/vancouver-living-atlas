/** Geometry audits and the offline bake consume exactly the same generator
 * in a single turn. A live engine can yield between consistent subtrees. */
export function finishSteps<T>(steps: Generator<void, T>) {
  for (;;) {
    const result = steps.next();
    if (result.done) return result.value;
  }
}
export async function runSteps<T>(
  steps: Generator<void, T>,
  checkpoint: () => Promise<boolean>,
) {
  let start = performance.now();
  for (;;) {
    const result = steps.next();
    if (result.done) return result.value;
    if (performance.now() - start < 8) continue;
    if (!(await checkpoint())) {
      steps.return(undefined as T);
      return undefined;
    }
    start = performance.now();
  }
}
