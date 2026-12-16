import * as T from 'three';
import type { CityEngine } from './engine';
import { harbourVisible } from './harbour-path';
import { readPack } from './startup-cache';
import type { SurfaceDecoder } from './startup-decoder';
import { unpackGeometry, type Surface } from './startup-surfaces';

export interface HarbourPart {
  file: string;
  sha: string;
  min: number[];
  max: number[];
  berth?: { position: number[]; length: number };
}

interface Area {
  part: HarbourPart;
  bounds: T.Box3;
  position: T.Vector3;
  model?: T.Group;
  retryAt: number;
}

// Only one low-priority request at a time. A complete harbour is six small
// groups, so re-entering a bay can reuse its geometry until city handoff.
export class StartupHarbour {
  ready = true;
  private areas: Area[];
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  private pending?: { area: Area; controller: AbortController };

  constructor(
    private city: CityEngine,
    private scene: T.Scene,
    private invalidate: () => void,
    private decoder: () => SurfaceDecoder,
    parts: HarbourPart[] = [],
    private read = readPack,
  ) {
    this.areas = parts.map((part) => ({
      part,
      bounds: new T.Box3(
        new T.Vector3().fromArray(part.min),
        new T.Vector3().fromArray(part.max),
      ),
      position: new T.Vector3().fromArray(part.berth?.position ?? [0, 0, 0]),
      retryAt: 0,
    }));
  }

  update(camera: T.PerspectiveCamera, local: boolean, canLoad = true) {
    this.ready = true;
    if (!this.areas.length) return;
    if (local) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(
        this.projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
    }
    const eye = camera.position;
    const now = performance.now();
    let next: Area | undefined;
    let best = Infinity;
    for (const area of this.areas) {
      const {
        bounds,
        part: { berth },
        model,
        position,
      } = area;
      const distance = bounds.distanceToPoint(eye);
      // Piers are permanent structures. Only harbour traffic follows the
      // user's switch, as in createHarbour and updateHarbour.
      const show =
        local &&
        (!!model || distance < 1500) &&
        this.frustum.intersectsBox(bounds) &&
        (!berth ||
          (this.city.settings.harbour &&
            harbourVisible(
              berth.length,
              eye.distanceTo(position),
              this.city.renderer.domElement.clientHeight || 800,
              camera.fov,
              eye.distanceTo(this.city.controls.target),
            )));
      if (show && !model) this.ready = false;
      if (model) model.visible = show;
      if (!show) {
        if (area === this.pending?.area) this.pending.controller.abort();
      } else if (!model && now >= area.retryAt && (berth || distance < best)) {
        next = area;
        best = berth ? 0 : distance;
      }
    }
    if (canLoad && next && !this.pending) {
      const controller = new AbortController();
      this.pending = { area: next, controller };
      void this.load(next, controller.signal);
    }
  }

  private async load(area: Area, signal: AbortSignal) {
    try {
      const packet = await this.read(area.part, signal, false, 4000);
      signal.throwIfAborted();
      const decoded = await this.decoder().read(packet);
      signal.throwIfAborted();
      const model = new T.Group();
      model.position.copy(area.position);
      model.quaternion.fromArray(packet.meta.quaternion);
      for (const item of decoded ?? unpackGeometry(packet))
        model.add(this.mesh(item));
      area.model = model;
      this.scene.add(model);
      this.invalidate();
      performance.mark('atlas.harbour-loaded.' + area.part.file);
    } catch {
      if (!signal.aborted) {
        area.retryAt = performance.now() + 15000;
        performance.mark('atlas.harbour-fallback.' + area.part.file);
      }
    } finally {
      this.pending = undefined;
    }
  }

  private mesh({ geometry, userData, name }: Surface) {
    const mesh = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial(
        userData.material as T.MeshStandardMaterialParameters,
      ),
    );
    mesh.name = name;
    mesh.castShadow = !!userData.castShadow;
    mesh.receiveShadow = !!userData.receiveShadow;
    return mesh;
  }

  dispose() {
    this.pending?.controller.abort();
    for (const { model } of this.areas) {
      model?.removeFromParent();
      model?.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.geometry.dispose();
        o.material.dispose();
      });
    }
    this.areas = [];
  }
}
