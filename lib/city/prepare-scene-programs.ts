import type * as THREE from 'three';

export interface SceneProgramPreparationOptions {
  signal?: AbortSignal;
  unavailable?: () => boolean;
  targetScene?: THREE.Scene;
  /** For streamed additions, leave existing programs to their current owners. */
  onlyNew?: boolean;
  pollMs?: number;
  pollBudgetMs?: number;
  timeoutMs?: number;
}

// Three links a native handle once. Recompiling a variant or restoring the
// context creates a new handle. Remember successes only, so an arriving train
// can share pending links without querying every warmed city program again.
const linkedPrograms = new WeakSet<WebGLProgram>();

/** Compile through Three's public API, then wait on a snapshot of native program
 * handles. Streamed assets may dispose their materials during this wait. Such
 * deleted programs are no longer needed and cannot invalidate another program's
 * readiness check. No material hooks/disposal methods or renderer properties are
 * borrowed, and every timer exception settles the returned Promise.
 *
 * Without KHR_parallel_shader_compile the LINK_STATUS query can block, as with
 * an ordinary first draw; readiness and real link failures are still checked. */
export async function prepareScenePrograms(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Object3D,
  camera: THREE.Camera,
  options: SceneProgramPreparationOptions = {},
): Promise<void> {
  if (options.signal?.aborted || options.unavailable?.()) throw aborted();
  const gl = renderer.getContext();
  const unavailable = () =>
    options.signal?.aborted || options.unavailable?.() || gl.isContextLost();
  if (unavailable()) throw aborted();
  const previous = options.onlyNew
    ? new Set(renderer.info.programs?.map((entry) => entry.program))
    : undefined;
  renderer.compile(scene, camera, options.targetScene);
  if (unavailable()) throw aborted();
  const pending = new Map<WebGLProgram, string>();
  const owners = options.onlyNew
    ? new Map<WebGLProgram, { program: unknown }>()
    : undefined;
  // Copy native handles now: Three's program wrapper clears .program on destroy.
  // The renderer.info array itself also changes as streaming releases resources.
  for (const entry of renderer.info.programs ?? []) {
    const program = entry.program as WebGLProgram | undefined;
    if (program && !previous?.has(program) && !linkedPrograms.has(program)) {
      pending.set(program, entry.name || `program ${entry.id}`);
      owners?.set(program, entry);
    }
  }
  if (!pending.size) return;
  const extension = gl.getExtension('KHR_parallel_shader_compile');
  const scheduler = (
    globalThis as { scheduler?: { yield?: () => Promise<void> } }
  ).scheduler;
  const pollMs = bounded(options.pollMs, 10, 1, 1000);
  const timeoutMs = bounded(options.timeoutMs, 120000, 1, 600000);
  const started = performance.now();

  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    let unvisited = pending.size;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      pending.clear();
      if (error !== undefined) reject(error);
      else resolve();
    };
    const onAbort = () => finish(aborted());
    const poll = () => {
      if (settled) return;
      try {
        if (unavailable()) {
          finish(aborted());
          return;
        }
        // Native program queries may synchronize with a busy driver. Give
        // the camera another frame between slices, and rotate incomplete
        // handles so they cannot starve later links.
        const budget = options.pollBudgetMs;
        const until =
          budget && budget > 0 ? performance.now() + budget : Infinity;
        let first = true;
        for (const [program, label] of pending) {
          if (unvisited === 0) break;
          // Always make progress even with a coarse or throttled clock.
          if (!first && performance.now() >= until) break;
          unvisited--;
          first = false;
          // Another preparation may have verified this link since our snapshot.
          // For a new private batch Three clears the wrapper on deletion.
          // isProgram can block behind *all* outstanding GPU work. Check
          // asynchronous KHR completion before synchronizing that handle.
          const owner = extension && owners?.get(program);
          if (
            linkedPrograms.has(program) ||
            (owner ? owner.program !== program : !gl.isProgram(program))
          ) {
            pending.delete(program);
            continue;
          }
          if (
            extension &&
            !gl.getProgramParameter(program, extension.COMPLETION_STATUS_KHR)
          ) {
            pending.delete(program);
            pending.set(program, label);
            continue;
          }
          if (owner && !gl.isProgram(program)) {
            pending.delete(program);
            continue;
          }
          if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const log = gl.getProgramInfoLog(program)?.trim().slice(0, 2000);
            throw new Error(
              `Scene shader link failed (${label})${log ? `: ${log}` : ''}`,
            );
          }
          linkedPrograms.add(program);
          pending.delete(program);
        }
        if (!pending.size) {
          finish();
          return;
        }
        const remaining = timeoutMs - (performance.now() - started);
        if (remaining <= 0) {
          finish(
            new Error(
              `Scene shader preparation timed out with ${pending.size} program(s) pending.`,
            ),
          );
          return;
        }
        // Give input and rendering a turn without a nested timer's minimum
        // delay. A full pass over links still in flight keeps its backoff.
        if (!unvisited) {
          unvisited = pending.size;
          timer = setTimeout(poll, Math.min(pollMs, remaining));
        } else if (scheduler?.yield) {
          void scheduler
            .yield()
            .then(poll, (error) => finish(error ?? aborted()));
        } else {
          timer = setTimeout(poll, 0);
        }
      } catch (error) {
        finish(error);
      }
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });
    if (options.pollBudgetMs) timer = setTimeout(poll, 0);
    else poll();
  });
}

function aborted() {
  return new DOMException(
    'Scene shader preparation is no longer available.',
    'AbortError',
  );
}
function bounded(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
) {
  return value !== undefined && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}
