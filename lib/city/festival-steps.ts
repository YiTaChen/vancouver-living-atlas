import * as T from 'three';

// Stop before a new, indivisible prop (yield true) or once the small CPU
// allowance runs out. Fast devices can finish several geometry batches in
// one update. Callers keep ownership of the generator and cancel on disposal.
export function advanceFestival(steps: Generator<true | void, void>) {
  const deadline = performance.now() + 5;
  for (;;) {
    const step = steps.next();
    if (step.done) return true;
    if (step.value || performance.now() >= deadline) return false;
  }
}

// These batches are built from indexed triangles in local space. Preserve
// Three's face order and Float32 accumulation while yielding between slices.
export function* festivalNormals(geometry: T.BufferGeometry) {
  const position = geometry.attributes.position;
  const index = geometry.index!.array;
  const normal = new Float32Array(position.count * 3);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(position, index[i]);
    b.fromBufferAttribute(position, index[i + 1]);
    c.fromBufferAttribute(position, index[i + 2]);
    c.sub(b).cross(a.sub(b));
    for (let j = i; j < i + 3; j++) {
      const offset = index[j] * 3;
      normal[offset] += c.x;
      normal[offset + 1] += c.y;
      normal[offset + 2] += c.z;
    }
    if ((i + 3) % 12288 === 0) yield;
  }
  for (let i = 0; i < normal.length; i += 3) {
    a.fromArray(normal, i).normalize().toArray(normal, i);
    if ((i + 3) % 24576 === 0) yield;
  }
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
}
