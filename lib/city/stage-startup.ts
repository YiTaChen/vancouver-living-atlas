import * as T from 'three';
import { makeLightingScene } from './gpu-landmark-warmup';
import { withRendererState } from './renderer-state';

const batchBytes = 8 * 1024 * 1024;
const minBytes = 32 * 1024;
const sliceMs = 4;

function collectVisible(scene: T.Scene | T.Group, camera: T.Camera) {
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
  const buffers = new Map<T.BufferGeometry, number>();
  const clipped = new Map<T.Material, T.Mesh>();
  scene.traverseVisible((object) => {
    if (
      !(
        object instanceof T.Mesh ||
        object instanceof T.Line ||
        object instanceof T.Points
      ) ||
      !object.layers.test(camera.layers)
    )
      return;
    const geometry: T.BufferGeometry = object.geometry;
    const materials: T.Material[] = Array.isArray(object.material)
      ? object.material
      : [object.material];
    const needsClip =
      object instanceof T.Mesh &&
      (!(object instanceof T.InstancedMesh) ||
        (object.count > 0 && !object.morphTexture)) &&
      materials.some(
        (m) => m.visible && m.clippingPlanes?.length && !clipped.has(m),
      );
    const bytes = buffers.has(geometry)
      ? 0
      : Object.values(geometry.attributes).reduce(
          (sum, a) => sum + a.array.byteLength,
          geometry.index?.array.byteLength ?? 0,
        );
    if (
      (!needsClip && bytes < minBytes) ||
      !materials.some((m) => m.visible) ||
      (object.frustumCulled && !frustum.intersectsObject(object))
    )
      return;
    if (bytes >= minBytes) buffers.set(geometry, bytes);
    if (needsClip)
      for (const m of materials)
        if (m.visible && m.clippingPlanes?.length && !clipped.has(m))
          clipped.set(m, object);
  });
  return { buffers, clipped };
}

/**
 * Prepare the visible city while the lightweight camera still owns the canvas.
 * Three uploads attributes during projection, even for an invisible material.
 * If that optimization changes, the real frame still owns the complete draw.
 * No application geometry, material or scene membership is changed here.
 */
export async function stageStartup(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  checkpoint: () => Promise<boolean>,
  programs: Promise<void> = Promise.resolve(),
  subject: T.Scene | T.Group = scene,
) {
  let active = true;
  const batch = new T.Scene();
  const target = new T.WebGLRenderTarget(1, 1);
  const invisible = new T.MeshBasicMaterial({ visible: false });
  const submit = (root: T.Scene) =>
    withRendererState(renderer, () => {
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(root, camera);
    });
  const upload = async () => {
    // A link failure can end the transaction while a gesture suspends upload.
    // Recheck ownership after each yield, before touching any scratch state.
    if (!(await checkpoint()) || !active) return;
    const { buffers, clipped } = collectVisible(subject, camera);
    if (!(await checkpoint()) || !active) return;
    let bytes = 0,
      remaining = buffers.size;
    for (const [geometry, size] of buffers) {
      const mesh = new T.Mesh(geometry, invisible);
      mesh.frustumCulled = false;
      mesh.layers.mask = camera.layers.mask;
      batch.add(mesh);
      bytes += size;
      // An individual geometry is indivisible. Yield immediately after a large one.
      if (--remaining && bytes < batchBytes && batch.children.length < 100)
        continue;
      submit(batch);
      batch.clear();
      bytes = 0;
      if (remaining && (!(await checkpoint()) || !active)) return;
    }
    return clipped;
  };
  try {
    const [, clipped] = await Promise.all([programs, upload()]);
    // Local clipping is selected at draw time. Compile alone misses these
    // variants for Science World, Canada Place and the other cutaway sites.
    if (!clipped?.size || !(await checkpoint())) return;
    const lit = makeLightingScene(scene, camera);
    const proxies: T.Mesh[] = [];
    let remaining = clipped.size;
    let limit = 2;
    let deadline = performance.now() + sliceMs;
    let draws = 0;
    for (const [material, source] of clipped) {
      // An ordinary Mesh would miss the instancing and instance-colour
      // shader variants used by the streamed station. One instance suffices.
      const proxy =
        source instanceof T.InstancedMesh
          ? new T.InstancedMesh(source.geometry, material, 1)
          : new T.Mesh(source.geometry, material);
      if (
        proxy instanceof T.InstancedMesh &&
        source instanceof T.InstancedMesh &&
        source.instanceColor
      )
        proxy.setColorAt(0, new T.Color());
      proxy.frustumCulled = false;
      proxy.layers.mask = camera.layers.mask;
      proxies.push(proxy);
      if (--remaining && proxies.length < Math.min(limit, 8 - draws)) continue;
      lit.add(...proxies);
      try {
        submit(lit);
      } finally {
        lit.remove(...proxies);
        for (const item of proxies)
          if (item instanceof T.InstancedMesh) item.dispose();
      }
      draws += proxies.length;
      proxies.length = 0;
      // Cheap materials share a tiny render and a scheduling turn. Cold
      // variants can block on a driver, so fall back to single draws then.
      const slow = performance.now() >= deadline;
      limit = slow ? 1 : Math.min(4, limit * 2);
      if (remaining && (slow || draws >= 8)) {
        if (!(await checkpoint())) return;
        deadline = performance.now() + sliceMs;
        draws = 0;
      }
    }
  } finally {
    active = false;
    batch.clear();
    invisible.dispose();
    target.dispose();
  }
}
