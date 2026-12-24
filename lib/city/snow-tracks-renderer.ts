import * as THREE from 'three';

// One ring of indexed quads. New strips reuse their predecessor's two endpoints
// and tread distance, so a curve has neither open seams nor a per-frame stamp.
export const TRACK_CAPACITY = 2048;
const FLOATS = 7;
const QUAD = FLOATS * 4;
export type Edge = { a: THREE.Vector3; b: THREE.Vector3 };

const vertexShader = `
  attribute vec2 imprint;
  uniform float weatherTime;
  varying vec2 vUv, vGround;
  varying float vSide, vOpacity;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    vUv = uv;
    vGround = position.xz;
    vSide = imprint.x;
    vOpacity = (1.0 - smoothstep(15.0, 55.0, weatherTime - imprint.y))
      * (1.0 - smoothstep(60.0, 105.0, -view.z));
  }
`;

const fragmentShader = `
  uniform float night, coverage;
  varying vec2 vUv, vGround;
  varying float vSide, vOpacity;
  float sole(vec2 p, vec2 halfSize, float radius) {
    vec2 d = abs(p) - halfSize + radius;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
  }
  void main() {
    float x = abs(vUv.x);
    float y = vUv.y;
    // Stable powder crumbling away at the edges, filtered at chase distance.
    vec2 g = vGround * 168.0;
    float closeUp = 1.0 - smoothstep(0.4, 1.7, length(fwidth(g)));
    vec3 bits = fract(floor(g).xyx * vec3(.1031, .11369, .13787));
    bits += dot(bits, bits.yzx + 19.19);
    float powder = closeUp * (fract((bits.x + bits.y) * bits.z) - .5);
    float edge, bars, recess;
    if (abs(vSide) > 0.5) {
      // Left and right soles have mirrored arches and a separate heel.
      vec2 p = vec2(vUv.x * vSide, y * 3.2);
      p.x += 0.08 * (p.y - 1.55) - 0.19 * exp(-pow(abs(p.y - 1.23) * 2.0, 2.0));
      float front = sole(p - vec2(-0.04, 2.07), vec2(0.64, 0.91), 0.53);
      float heel = sole(p - vec2(0.04, 0.63), vec2(0.55, 0.43), 0.31);
      edge = min(front, heel);
      bars = min(abs(fract(10.0 * y - abs(p.x) * 0.73) - 0.5),
                 abs(abs(p.x) - 0.32) * 3.8);
      recess = 0.68;
    } else {
      // Twin compressed channels with fine diagonal winter tyre sipes.
      edge = x - 0.66 + 0.028 * sin(y * 41.0 + vUv.x * 2.0);
      bars = min(abs(fract(y * 6.8 - x * 0.68) - 0.5), abs(x - 0.30) * 3.4);
      recess = 0.49;
    }
    float aa = clamp(fwidth(edge), 0.045, 0.26);
    edge += powder * 0.075;
    float bed = 1.0 - smoothstep(-aa, aa, edge);
    float detail = 1.0 - smoothstep(0.08, 0.34, fwidth(y) * 8.0);
    float tread = (1.0 - smoothstep(0.07, 0.18, bars)) * detail;
    float rim = 1.0 - smoothstep(0.05, 0.24, abs(edge));
    float shadow = bed * (recess + 0.20 * rim - 0.25 * tread + 0.13 * powder);
    float lip = rim * (1.0 - bed) * (0.29 + 0.15 * vUv.x + 0.20 * powder);
    float alpha = (shadow + lip) * coverage * vOpacity;
    if (alpha < 0.005) discard;
    vec3 ice = mix(vec3(0.047, 0.097, 0.164), vec3(0.004, 0.010, 0.019), night);
    vec3 snow = mix(vec3(1.0), vec3(0.11, 0.15, 0.22), night);
    gl_FragColor = vec4(mix(ice, snow, lip / (shadow + lip)), alpha);
    #include <colorspace_fragment>
  }
`;

export class SnowTrackBuffer {
  private readonly vertices = new THREE.InterleavedBuffer(
    new Float32Array(TRACK_CAPACITY * QUAD),
    FLOATS,
  ).setUsage(THREE.DynamicDrawUsage);
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private cursor = 0;
  private lastStamp = -Infinity;
  private time = 0;

  constructor(night: { value: number }) {
    const geometry = new THREE.BufferGeometry();
    const indices = new Uint16Array(TRACK_CAPACITY * 6);
    for (let i = 0; i < TRACK_CAPACITY; i++) {
      const j = i * 4;
      indices.set([j, j + 1, j + 2, j + 1, j + 3, j + 2], i * 6);
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.setAttribute(
      'position',
      new THREE.InterleavedBufferAttribute(this.vertices, 3, 0),
    );
    geometry.setAttribute(
      'uv',
      new THREE.InterleavedBufferAttribute(this.vertices, 2, 3),
    );
    geometry.setAttribute(
      'imprint',
      new THREE.InterleavedBufferAttribute(this.vertices, 2, 5),
    );
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { weatherTime: { value: 0 }, coverage: { value: 1 }, night },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        toneMapped: false,
        vertexShader,
        fragmentShader,
      }),
    );
    this.mesh.name = 'Snow • boot prints and tyre treads';
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.raycast = () => {};
  }

  clear() {
    this.mesh.visible = false;
    this.mesh.geometry.setDrawRange(0, 0);
    this.cursor = 0;
    this.lastStamp = -Infinity;
  }

  update(dt: number, snowfall: number, accumulation: number) {
    // Integrate the rate so stopping the flakes freezes old prints in place.
    this.time += (dt * snowfall) / 60;
    this.mesh.material.uniforms.weatherTime.value = this.time;
    this.mesh.material.uniforms.coverage.value = Math.sqrt(accumulation / 100);
    if (this.cursor && this.time - this.lastStamp > 55) this.clear();
  }

  stamp(start: Edge, end: Edge, v0: number, v1: number, side = 0) {
    const offset = (this.cursor++ % TRACK_CAPACITY) * QUAD;
    const data = this.vertices.array;
    let i = offset;
    for (const p of [start.a, start.b, end.a, end.b]) {
      const vertex = (i - offset) / FLOATS;
      data[i++] = p.x;
      data[i++] = p.y + 0.03; // Also clear the 25 mm road paint layer.
      data[i++] = p.z;
      data[i++] = vertex % 2 ? 1 : -1;
      data[i++] = vertex < 2 ? v0 : v1;
      data[i++] = side;
      data[i++] = this.time;
    }
    // At most two contiguous ranges even during startup without a draw.
    const ranges = this.vertices.updateRanges;
    const last = ranges[ranges.length - 1];
    if (last && offset === last.start + last.count) last.count += QUAD;
    else if (ranges.length < 2) this.vertices.addUpdateRange(offset, QUAD);
    else {
      this.vertices.clearUpdateRanges();
      this.vertices.addUpdateRange(0, data.length);
    }
    this.vertices.needsUpdate = true;
    this.lastStamp = this.time;
    this.mesh.geometry.setDrawRange(
      0,
      Math.min(this.cursor, TRACK_CAPACITY) * 6,
    );
    this.mesh.visible = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
