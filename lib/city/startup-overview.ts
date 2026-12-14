import * as T from 'three';
import type { CityEngine } from './engine';
import type { readPack } from './startup-cache';

/** Shares the real camera, controls, WebGL context and coordinate system.
 * No screen-space placeholder and no proxy surfaces in the physics scene. */
export class StartupOverview {
  private shadow: T.DataTexture;
  private scene = new T.Scene();
  private frame = 0;
  private changed = true;
  private inputAt = -Infinity;
  private before = new T.Vector3();
  private responded = false;
  private pending = false;
  private priorMin: number;
  private priorPolar: number;
  private lastWidth = 0;
  private lastHeight = 0;
  private input = (ev: Event) => {
    if (
      !ev.isTrusted ||
      (ev.type === 'pointermove' && !(ev as PointerEvent).buttons)
    )
      return;
    this.inputAt = performance.now();
    if (!this.responded && !this.pending) {
      this.pending = true;
      this.before.copy(this.city.camera.position);
      performance.mark('atlas.first-input');
    }
  };
  private invalidate = () => {
    this.changed = true;
  };
  constructor(
    private city: CityEngine,
    packet: Awaited<ReturnType<typeof readPack>>,
  ) {
    const { meta, buffer } = packet;
    const scene = this.scene;
    scene.background = new T.Color(0xc4deea);
    scene.fog = new T.FogExp2(0xc4deea, 0.000035);
    const sea = new T.Mesh(
      new T.PlaneGeometry(70000, 70000),
      new T.MeshBasicMaterial({ color: 0x24647a, toneMapped: false }),
    );
    sea.rotation.x = -Math.PI / 2;
    scene.add(sea);
    const shadow = (this.shadow = new T.DataTexture(
      new Uint8Array(buffer, buffer.byteLength - meta.size ** 2),
      meta.size,
      meta.size,
      T.RedFormat,
    ));
    shadow.magFilter = shadow.minFilter = T.LinearFilter;
    shadow.needsUpdate = true;
    const surface = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      toneMapped: false,
    });
    // Directional lighting is baked in linear space. Floor bands are evaluated
    // only on walls and fade with pixel footprint to avoid moiré in the skyline.
    const light = (material: T.MeshBasicMaterial, walls: boolean) => {
      material.customProgramCacheKey = () =>
        walls ? 'atlas-wall' : 'atlas-street';
      material.onBeforeCompile = (s) => {
        s.uniforms.sunMap = { value: shadow };
        s.uniforms.sunProjection = {
          value: new T.Vector3(...meta.sunXZ, meta.span),
        };
        s.vertexShader =
          (walls ? 'attribute float wall;' : '') +
          `varying vec4 atlasPos;
      ` +
          s.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
       atlasPos=vec4((modelMatrix*vec4(position,1.)).xyz,${walls ? 'wall' : '0.'});`,
          );
        s.fragmentShader =
          `varying vec4 atlasPos;
      uniform sampler2D sunMap;
      uniform vec3 sunProjection;
      ` +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
      vec2 uvSun=(atlasPos.xz-atlasPos.y*sunProjection.xy)/sunProjection.z+.5;
      float occ=smoothstep(3.,10.,texture2D(sunMap,uvSun).r*255.-atlasPos.y);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.48,.56,.66),occ);
      float floorNo=atlasPos.y/3.2;
      float w=max(fwidth(floorNo),.001);
      float band=1.-smoothstep(.25-w,.25+w,abs(fract(floorNo)-.5));
      diffuseColor.rgb*=1.-atlasPos.w*band*(1.-smoothstep(.35,1.1,w))*.45;`,
          );
      };
    };
    light(surface, true);
    const col = new T.Color();
    let offset = 0;
    for (const { count, scale } of meta.layers) {
      const p = new Float32Array(count * 3),
        color = new Uint8Array(count * 3),
        walls = new Uint8Array(count);
      const codes = new DataView(buffer, offset, count * 4),
        coords = new Int16Array(buffer, offset + count * 4, count * 3);
      offset += count * 10;
      for (let i = 0; i < count; i++) {
        p[i * 3] = coords[i] / scale;
        p[i * 3 + 1] = coords[i + count] / 8;
        p[i * 3 + 2] = coords[i + 2 * count] / scale;
        const code = codes.getUint32(4 * i, true);
        walls[i] = code >>> 24;
        col.setHex(code & 0xffffff);
        color[3 * i] = Math.round(col.r * 255);
        color[3 * i + 1] = Math.round(col.g * 255);
        color[3 * i + 2] = Math.round(col.b * 255);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(p, 3));
      g.setAttribute('color', new T.BufferAttribute(color, 3, true));
      g.setAttribute('wall', new T.BufferAttribute(walls, 1));
      const mesh = new T.Mesh(g, surface);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    const street = new T.BufferGeometry();
    street.setAttribute(
      'position',
      new T.BufferAttribute(new Int16Array(buffer, offset, meta.streets), 3),
    );
    const ribbons = new T.Mesh(
      street,
      new T.MeshBasicMaterial({
        color: 0x727575,
        side: T.DoubleSide,
        toneMapped: false,
      }),
    );
    light(ribbons.material, false);
    ribbons.scale.setScalar(0.25);
    scene.add(ribbons);
    const trees = new Int16Array(buffer, offset + meta.streets * 2);
    const canopy = new T.InstancedMesh(
      new T.ConeGeometry(1, 1, 5),
      new T.MeshBasicMaterial({ toneMapped: false }),
      meta.trees,
    );
    const mat = new T.Matrix4();
    for (let i = 0; i < meta.trees; i++) {
      const j = i * 4,
        h = Math.abs(trees[j + 3]) / 4;
      const needle = trees[j + 3] < 0;
      mat.makeScale(h * (needle ? 0.26 : 0.38), h, h * (needle ? 0.26 : 0.38));
      mat.setPosition(trees[j] / 4, trees[j + 1] / 4 + h / 2, trees[j + 2] / 4);
      canopy.setMatrixAt(i, mat);
      canopy.setColorAt(
        i,
        col
          .setHex(needle ? 0x315c45 : 0x63844f)
          .multiplyScalar(0.8 + 0.12 * (i % 5)),
      );
    }
    scene.add(canopy);
    const controls = city.controls;
    this.priorMin = controls.minDistance;
    this.priorPolar = controls.maxPolarAngle;
    controls.minDistance = 260;
    controls.maxPolarAngle = Math.PI * 0.405;
    controls.addEventListener('change', this.invalidate);
    for (const type of ['wheel', 'pointermove'])
      city.renderer.domElement.addEventListener(type, this.input, {
        capture: true,
        passive: true,
      });
    this.draw();
  }
  private draw = () => {
    const { renderer, camera, controls, container } = this.city;
    if (this.city.disposed || this.city.contextLost) return;
    this.frame = requestAnimationFrame(this.draw);
    if (document.hidden || this.city.pageSuspended) return;
    controls.update();
    if (
      !this.changed &&
      this.lastWidth === container.clientWidth &&
      this.lastHeight === container.clientHeight
    )
      return;
    this.lastWidth = container.clientWidth;
    this.lastHeight = container.clientHeight;
    this.changed = false;
    const update = renderer.shadowMap.needsUpdate;
    try {
      renderer.render(this.scene, camera);
    } finally {
      renderer.shadowMap.needsUpdate = update;
    }
    if (
      this.pending &&
      camera.position.distanceToSquared(this.before) > 0.0001
    ) {
      this.responded = true;
      this.pending = false;
      performance.mark('atlas.camera-response');
    }
  };
  /** Let active gestures run between indivisible legacy factories. Limit
   * starvation even for continuous touch or trackpad input. */
  async yieldForInput() {
    const deadline = performance.now() + 6000;
    while (
      !this.city.disposed &&
      performance.now() - this.inputAt < 160 &&
      performance.now() < deadline
    )
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
  }
  dispose() {
    cancelAnimationFrame(this.frame);
    const controls = this.city.controls;
    controls.removeEventListener('change', this.invalidate);
    controls.minDistance = this.priorMin;
    controls.maxPolarAngle = this.priorPolar;
    for (const type of ['wheel', 'pointermove'])
      this.city.renderer.domElement.removeEventListener(type, this.input, true);
    const materials = new Set<T.Material>();
    this.scene.traverse((m) => {
      if (!(m instanceof T.Mesh)) return;
      if (m instanceof T.InstancedMesh) m.dispose();
      m.geometry.dispose();
      materials.add(m.material);
    });
    materials.forEach((m) => m.dispose());
    this.shadow.dispose();
    this.scene.clear();
  }
}
