import * as T from 'three';
import type { CityEngine } from './engine';
import {
  setMainStreetStation,
  type GuidewayFrame,
} from './skytrain-guideway-clearance';

export interface StationFrame extends GuidewayFrame {
  seed: number;
  podium: number;
}

// Static draw only. The real station owns walking floors, portals and trains.
export class StartupStation extends T.Group {
  private rendered = false;
  constructor(
    private city: CityEngine,
    private frame: StationFrame,
    private x: number,
    private z: number,
  ) {
    super();
    if (
      x !== 1800 ||
      z !== 1200 ||
      !Array.isArray(frame.origin) ||
      frame.origin.length !== 3 ||
      ![
        ...frame.origin,
        frame.yaw,
        frame.railY,
        frame.seed,
        frame.podium,
      ].every(Number.isFinite)
    )
      throw Error('Invalid Main Street frame');
    this.name = 'Main Street / regional exterior';
    this.visible = false;
  }
  install(mesh: T.Mesh) {
    mesh.onAfterRender = (_renderer, _scene, _camera, _geometry, material) => {
      if (this.rendered || material !== mesh.material || !this.visible) return;
      this.rendered = true;
      performance.mark('atlas.startup-station-rendered');
    };
    this.add(mesh);
  }
  update(streets: readonly { x: number; z: number }[]) {
    // A speculative land packet must never displace the GIS building.
    const show =
      !!this.parent?.parent?.parent &&
      this.city.settings.trains &&
      streets.some((d) => d.x === this.x && d.z === this.z);
    if (show === this.visible) return;
    if (!show) return this.clearMask();
    this.city.startupStation = this;
    this.setTrains(true);
  }
  setTrains(enabled: boolean) {
    this.visible = enabled;
    if (!enabled) return setMainStreetStation(this.city.uniforms, null);
    setMainStreetStation(
      this.city.uniforms,
      this.frame,
      this.frame.seed,
      this.frame.podium,
    );
  }
  private clearMask() {
    if (this.city.startupStation !== this) return;
    this.city.startupStation = undefined;
    this.setTrains(false);
  }
  dispose() {
    this.clearMask();
    this.removeFromParent();
    for (const m of this.children)
      if (m instanceof T.Mesh) {
        m.geometry.dispose();
        m.material.dispose();
      }
    this.clear();
  }
}
