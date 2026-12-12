import * as THREE from 'three';

/** One camera-local cell, wrapped in world space so the driver moves through it.
 * GPU animation keeps particle count and upload cost independent of city size.
 * Project the rain vector into the camera plane, including for banked views. */
const vertex = `
  attribute vec4 scatter;
  uniform float seconds, rain, pixelScale, minDistance;
  varying vec2 coords;
  varying float visibility;
  void main() {
    bool fallingRain = rain > 0.0;
    float speed = (fallingRain ? 9.0 + 6.0*rain : 1.35) * (0.7 + scatter.w*0.6);
    vec3 velocity = vec3(0.95, -speed, 0.38);
    vec3 fall = velocity * seconds;
    if (!fallingRain) {
      fall.x += sin(seconds*1.04 + scatter.z*21.0)*0.55;
      fall.z += cos(seconds*0.73 + scatter.x*28.0)*0.52;
    }
    const vec3 extent = vec3(42.0, 30.0, 42.0);
    vec3 offset = mod(scatter.xyz * extent + fall - cameraPosition, extent) - extent*0.5;
    vec3 center = mat3(viewMatrix) * offset;
    float depth = max(-center.z, 0.01);
    vec2 wind = (mat3(viewMatrix) * velocity).xy;
    float projected = length(wind);
    vec2 axis = projected > 0.01 ? wind / projected : vec2(0.0, 1.0);
    vec2 side = vec2(axis.y, -axis.x);
    float pixel = depth * pixelScale;
    float width = fallingRain ? max(pixel * 1.18, 0.009) :
      max(pixel * 1.6, 0.019 + scatter.w * 0.031);
    float size = fallingRain ? max(2.0*width, projected * (0.013 + scatter.w*0.014)) : width;
    center.xy += position.x * side * width + position.y * axis * size;
    gl_Position = projectionMatrix * vec4(center, 1.0);
    coords = position.xy * 2.0;
    visibility = smoothstep(minDistance, minDistance + 1.6, depth) *
      (1.0 - smoothstep(10.0, 20.5, length(offset))) * (0.55 + 0.45 * scatter.w);
  }
`;
const fragment = `
  uniform float rain, night;
  varying vec2 coords;
  varying float visibility;
  void main() {
    float mask = 1.0 - smoothstep(0.13, 1.0, dot(coords,coords));
    float a = rain > 0.0 ? 0.27 + 0.34 * rain : 0.98;
    vec3 color = mix(vec3(1.18,1.3,1.42),vec3(0.66,0.78,0.96),night);
    gl_FragColor = vec4(color, mask * a * visibility);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
export class LocalPrecipitation {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    uniforms: {
      seconds: { value: 0 },
      rain: { value: 0 },
      night: { value: 0 },
      pixelScale: { value: 0.002 },
      minDistance: { value: 0.85 },
    },
  });
  readonly mesh = new THREE.Mesh(this.geometry, this.material);

  constructor(scene: THREE.Scene) {
    const seeds = new Float32Array(4700 * 4);
    let state = 42798;
    for (let i = 0; i < seeds.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      seeds[i] = state / 4294967296;
    }
    this.geometry.setAttribute(
      'scatter',
      new THREE.InstancedBufferAttribute(seeds, 4),
    );
    this.geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
        3,
      ),
    );
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.instanceCount = 0;
    this.mesh.name = 'Local precipitation';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.userData.excludeFromPicking = true;
    this.mesh.userData.excludeFromSSAO = true;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  update(
    time: number,
    rain: number,
    snow: boolean,
    night: number,
    camera: THREE.PerspectiveCamera,
    height: number,
    sheltered: boolean,
    compact: boolean,
    inCar: boolean,
  ) {
    this.mesh.visible = !sheltered && (snow || rain > 0);
    if (!this.mesh.visible) return;
    const u = this.material.uniforms;
    u.seconds.value = time;
    u.rain.value = rain;
    u.night.value = night;
    u.minDistance.value = Math.max(camera.near, inCar ? 1.5 : 0.65);
    u.pixelScale.value =
      2 / Math.max(1, height * camera.projectionMatrix.elements[5]);
    this.geometry.instanceCount = Math.round(
      (compact ? 2350 : 4700) * (snow ? 0.93 : 0.06 + rain * 0.94),
    );
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
