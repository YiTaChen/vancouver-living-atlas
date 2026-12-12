import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type HolidaySite = {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw?: number;
  range: number;
  build: (k: HolidayKit) => void;
};

// Sites share one solid and one light draw each. Keep the bulb centres in
// local space so day/night transitions and twinkling never rewrite a buffer.
const bulbVertex = `
attribute vec3 tint;
attribute vec2 bulb;
uniform float seconds, night, scale, pixelRatio;
varying vec3 rgb;
varying float strength;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mv;
  float depth=max(1.,-mv.z);
  float projected=scale*bulb.x*projectionMatrix[1][1]/depth;
  float flicker=sin(dot(position,vec3(8.7,9.13,3.3))+seconds*(1.5+.35*sin(position.x)));
  strength=(.17+.64*night)*(1.+bulb.y*.35*flicker);
  strength*=smoothstep(.03,1.5,projected/pixelRatio);
  gl_PointSize=clamp(projected,3.*pixelRatio,68.*pixelRatio);
  rgb=tint;
}`;
const bulbFragment = `
varying vec3 rgb;
varying float strength;
void main(){
  vec2 d=gl_PointCoord-.5;
  float r=dot(d,d);
  if(r>.25)discard;
  float hot=exp(-r*194.);
  float glow=exp(-r*42.)*.38+exp(-r*16.)*.095;
  gl_FragColor=vec4(rgb*1.45+vec3(.29,.19,.11)*hot, strength*(hot*1.85+glow));
  #include <colorspace_fragment>
}`;

const sphere = new THREE.SphereGeometry(1, 8, 4)
  .toNonIndexed()
  .getAttribute('position');
export class HolidayKit {
  private xyz: number[] = [];
  private rgba: number[] = [];
  private lamps: number[] = [];
  private hues: number[] = [];
  private sizes: number[] = [];
  private color = new THREE.Color();
  // One rotating assembly per site. Non-indexed positions and points are
  // appended in order, so a uniform range selects both without new attributes.
  private wheel?: { z: number; body: number[]; lights: number[] };
  turntable(z: number, build: () => void) {
    const first = this.xyz.length / 3,
      lamp = this.lamps.length / 3;
    build();
    this.wheel = {
      z,
      body: [first, this.xyz.length / 3],
      lights: [lamp, this.lamps.length / 3],
    };
  }
  tri(a: V3, b: V3, c: V3, hex: number, lit = false) {
    this.xyz.push(...a, ...b, ...c);
    const { r, g, b: blue } = this.color.setHex(hex);
    for (let i = 0; i < 3; i++)
      this.rgba.push(
        Math.round(r * 255),
        Math.round(g * 255),
        Math.round(blue * 255),
        lit ? 255 : 0,
      );
  }
  quad(a: V3, b: V3, c: V3, d: V3, hex: number, lit = false) {
    this.tri(a, b, c, hex, lit);
    this.tri(a, c, d, hex, lit);
  }
  box(center: V3, fullSize: V3, hex: number, lit = false, yaw = 0) {
    const [x, y, z] = center,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const corners: V3[] = [];
    for (let i = 0; i < 8; i++) {
      const dx = fullSize[0] * ((i & 1) - 0.5),
        dz = fullSize[2] * (((i >> 1) & 1) - 0.5);
      corners.push([
        x + c * dx + s * dz,
        y + fullSize[1] * ((i >> 2) - 0.5),
        z - s * dx + c * dz,
      ]);
    }
    for (const [a, b, d, e] of [
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ])
      this.quad(corners[a], corners[b], corners[d], corners[e], hex, lit);
  }
  rod(a: V3, b: V3, radius: number, hex: number, lit = false, sides = 5) {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (dir.lengthSq() < 1e-10) return;
    dir.normalize();
    const u = new THREE.Vector3(
      ...(Math.abs(dir.y) > 0.95 ? ([1, 0, 0] as const) : ([0, 1, 0] as const)),
    )
      .cross(dir)
      .normalize();
    const v = new THREE.Vector3().crossVectors(dir, u);
    const rim = (o: V3, i: number): V3 => {
      const phase = (i * Math.PI * 2) / sides,
        r = radius * Math.cos(phase),
        s = radius * Math.sin(phase);
      return [
        o[0] + r * u.x + s * v.x,
        o[1] + r * u.y + s * v.y,
        o[2] + r * u.z + s * v.z,
      ];
    };
    let p = rim(a, 0),
      q = rim(b, 0);
    for (let i = 1; i <= sides; i++) {
      const h = rim(a, i),
        t = rim(b, i);
      this.quad(p, h, t, q, hex, lit);
      if (radius > 0.065) {
        this.tri(a, h, p, hex, lit);
        this.tri(b, q, t, hex, lit);
      }
      p = h;
      q = t;
    }
  }
  ball(center: V3, radius: number, hex: number, lit = false) {
    const at = (i: number): V3 => [
      center[0] + sphere.getX(i) * radius,
      center[1] + sphere.getY(i) * radius,
      center[2] + sphere.getZ(i) * radius,
    ];
    for (let i = 0; i < sphere.count; i += 3)
      this.tri(at(i), at(i + 1), at(i + 2), hex, lit);
  }
  light(p: V3, hex: number, size = 0.45, twinkle = 0.25) {
    this.lamps.push(...p);
    const { r, g, b } = this.color.setHex(hex);
    this.hues.push(r, g, b);
    this.sizes.push(size, twinkle);
  }
  finish(site: HolidaySite) {
    const root = new THREE.Group();
    root.name = 'Holiday · ' + site.id;
    root.position.set(site.x, site.y, site.z);
    root.rotation.y = site.yaw ?? 0;
    const shade = { value: 0 },
      clock = { value: 0 };
    const wheel = this.wheel;
    const courtyard = site.id === 'market' || site.id === 'gallery';
    const warmFloor =
      site.id === 'gallery'
        ? 'float pool=exp(-pow((length(festivalPosition.xz)-3.9)*.92,2.));'
        : `vec2 mirrored = vec2(abs(festivalPosition.x), festivalPosition.z);
      float radius=min(length(mirrored-vec2(6.5,3.4)),length(mirrored-vec2(6.7,-1.)));
      radius=min(radius,length((mirrored-vec2(0.,-.45))*vec2(.58,1.)));
      float pool=exp(-radius*radius*.21);`;

    const rotor = wheel
      ? `
      uniform vec2 turning;
      uniform float pivotZ;
      mat2 yawAt(float time){
        float a=(float(gl_VertexID)>=turning.x && float(gl_VertexID)<turning.y)?time*.34:0.;
        return mat2(cos(a),sin(a),-sin(a),cos(a));
      }
      vec3 spin(vec3 p,float time){
        p.z-=pivotZ;
        p.xz=yawAt(time)*p.xz;
        p.z+=pivotZ;
        return p;
      }
    `
      : '';
    const rotorUniforms = (span: number[]) => ({
      turning: { value: new THREE.Vector2(span[0], span[1]) },
      pivotZ: { value: wheel?.z ?? 0 },
    });
    const body = new THREE.BufferGeometry();
    body.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.xyz, 3),
    );
    body.setAttribute(
      'festive',
      new THREE.Uint8BufferAttribute(this.rgba, 4, true),
    );
    body.computeVertexNormals();
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    material.customProgramCacheKey = () =>
      'holiday-batch-v2-' +
      (courtyard ? site.id : 'standard') +
      (wheel ? '-rotor' : '');
    material.onBeforeCompile = (shader) => {
      shader.uniforms.holidayNight = shade;
      shader.vertexShader =
        'attribute vec4 festive;varying vec4 finishColour;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nfinishColour=festive;',
        );
      if (wheel) {
        Object.assign(shader.uniforms, rotorUniforms(wheel.body), {
          seconds: clock,
        });
        shader.vertexShader =
          rotor +
          'uniform float seconds;\n' +
          shader.vertexShader
            .replace(
              '#include <beginnormal_vertex>',
              '#include <beginnormal_vertex>\nobjectNormal.xz=yawAt(seconds)*objectNormal.xz;',
            )
            .replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\ntransformed=spin(transformed,seconds);',
            );
      }
      shader.fragmentShader =
        'varying vec4 finishColour; uniform float holidayNight;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
       #include <color_fragment>
       diffuseColor.rgb *= finishColour.rgb;
       totalEmissiveRadiance += finishColour.rgb * (holidayNight * .16 + finishColour.a * (.33 + holidayNight*1.17));
     `,
        );
      // Analytic warm pools across the paving and decking, evaluated in
      // the same batch as the cabins. No extra scene lights or shadow maps.
      if (courtyard) {
        const varying = 'varying vec3 festivalPosition;\n';
        shader.vertexShader =
          varying +
          shader.vertexShader.replace(
            'finishColour=festive;',
            'finishColour=festive; festivalPosition=position;',
          );
        shader.fragmentShader =
          varying +
          shader.fragmentShader.replace(
            '#include <emissivemap_fragment>',
            `
          #include <emissivemap_fragment>
          if(festivalPosition.y<.27){
            ${warmFloor}
            totalEmissiveRadiance+=vec3(.19,.073,.019)*pool*holidayNight;
          }
        `,
          );
      }
    };
    const solid = new THREE.Mesh(body, material);
    const points = new THREE.BufferGeometry();
    points.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.lamps, 3),
    );
    points.setAttribute('tint', new THREE.Float32BufferAttribute(this.hues, 3));
    points.setAttribute(
      'bulb',
      new THREE.Float32BufferAttribute(this.sizes, 2),
    );
    const lamps = new THREE.Points(
      points,
      new THREE.ShaderMaterial({
        vertexShader: wheel
          ? rotor +
            bulbVertex.replace(
              'vec4(position,1.)',
              'vec4(spin(position,seconds),1.)',
            )
          : bulbVertex,
        fragmentShader: bulbFragment,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          night: shade,
          seconds: clock,
          ...(wheel ? rotorUniforms(wheel.lights) : {}),
          scale: { value: 450 },
          pixelRatio: { value: 1 },
        },
      }),
    );
    const viewport = new THREE.Vector4();
    lamps.renderOrder = 8;
    lamps.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(viewport);
      lamps.material.uniforms.scale.value = viewport.w * 0.5;
      lamps.material.uniforms.pixelRatio.value = renderer.getPixelRatio();
    };
    for (const obj of [solid, lamps]) {
      obj.userData.appearanceOnly = true;
      obj.userData.cameraCollision = false;
      obj.userData.travelOcclusion = false;
      obj.raycast = () => {};
      if (obj.geometry.getAttribute('position').count) root.add(obj);
    }
    return {
      root,
      update(seconds: number, night: number) {
        lamps.material.uniforms.seconds.value = seconds;
        shade.value = night;
      },
      dispose() {
        root.removeFromParent();
        body.dispose();
        material.dispose();
        points.dispose();
        lamps.material.dispose();
      },
    };
  }
}
