import * as T from 'three';
import type { CityEngine } from './engine';
import { project, hash } from './geo';
import data from './water-clock.json';

// The four elevations share a single finish and a single clock face. Pack
// the editable Blender parts at runtime only when arriving on Water Street.
function frame() {
  const shapes = [
    new T.BoxGeometry(),
    new T.CylinderGeometry(0.5, 0.5, 1, 12),
    new T.SphereGeometry(0.5, 10, 6),
  ];
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const c = new T.Color(),
    p = new T.Vector3(),
    pose = new T.Object3D();
  for (const [part, colour, x, y, z, w, h, d, tilt] of data.parts) {
    const shape = shapes[part];
    pose.position.set(x / 1000, y / 1000, z / 1000);
    pose.rotation.z = (tilt * Math.PI) / 180;
    pose.scale.set(w / 1000, h / 1000, d / 1000);
    pose.updateMatrix();
    c.setHex(data.colours[colour]);
    const pos = shape.getAttribute('position');
    const start = xyz.length / 3;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(pose.matrix);
      xyz.push(p.x, p.y, p.z);
      rgb.push(c.r, c.g, c.b);
    }
    for (const i of shape.index!.array) indices.push(i + start);
  }
  shapes.forEach((s) => s.dispose());
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function dial() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  ctx.translate(192, 192);
  function circle(x: number, y: number, r: number, fill: string) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function paint(hour: number) {
    ctx.fillStyle = '#0b2734';
    ctx.fillRect(-192, -192, 384, 384);
    for (let j = 0; j < 4; j++) {
      circle(-144, -144, 32, '#ebb974');
      circle(-144, -144, 27, '#20534e');
      circle(-144, -144, 10, '#fff1bb');
      ctx.rotate(Math.PI / 2);
    }
    circle(0, 0, 188, '#f3bf76');
    circle(0, 0, 179, '#2c304a');
    circle(0, 0, 161, '#ffeda1');
    circle(0, 0, 154, '#fff9e9');
    ctx.font = 'bold 32px Georgia';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#16152b';
    for (let i = 1; i <= 60; i++) {
      const a = (i * Math.PI) / 30;
      if (i % 5 === 0)
        ctx.fillText(String(i / 5), 118 * Math.sin(a), -118 * Math.cos(a));
      ctx.save();
      ctx.rotate(a);
      ctx.fillRect(-2, -151, 4, i % 5 ? 7 : 15);
      ctx.fillStyle = '#ffffe6';
      ctx.fillRect(-1, -174, 2, 7);
      ctx.restore();
    }
    ctx.font = 'bold 12px Georgia';
    ctx.fillText('GASTOWN', 0, -52);
    ctx.fillText('1977', 0, 62);
    function hand(angle: number, length: number, width: number) {
      ctx.save();
      ctx.rotate(angle);
      ctx.fillRect(-width / 2, -length, width, length + 19);
      circle(0, -length * 0.79, width, '#16152b');
      ctx.restore();
    }
    hand((hour * Math.PI) / 6, 79, 9);
    hand(hour * Math.PI * 2, 110, 6);
    circle(0, 0, 13, '#181620');
    circle(0, 0, 7, '#c39642');
    texture.needsUpdate = true;
  }
  return { texture, paint };
}

export function makeWaterClock(e: CityEngine) {
  const group = new T.Group();
  const [x, z] = project([-123.10865, 49.28443]);
  group.position.set(x, e.elevation(x, z) + 1.3, z);
  group.name = 'Water Street • holiday clock';
  group.userData.sheltered = true;
  const dialFace = dial();
  const bronze = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.42,
  });
  const power = e.snowCover.night;
  bronze.onBeforeCompile = (shader) => {
    shader.uniforms.lantern = power;
    shader.fragmentShader =
      'uniform float lantern;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb*vec3(.71,.55,.28)*lantern*(.48+.52*abs(normal.z));`,
      );
  };
  const faces = new T.MeshBasicMaterial({
    map: dialFace.texture,
    toneMapped: false,
  });
  const frameMesh = new T.InstancedMesh(frame(), bronze, 4);
  const glass = new T.InstancedMesh(new T.PlaneGeometry(0.96, 0.96), faces, 4);
  const pose = new T.Matrix4();
  for (let j = 0; j < 4; j++) {
    const a = (j * Math.PI) / 2;
    pose.makeRotationY(a);
    frameMesh.setMatrixAt(j, pose);
    pose.setPosition(Math.sin(a) * 0.575, 4.41, Math.cos(a) * 0.575);
    glass.setMatrixAt(j, pose);
  }
  const vapor = new T.BufferGeometry();
  const particles = [];
  for (let i = 0; i < 42; i++)
    particles.push(hash(i * 29), hash(i * 19 + 8) - 0.5, hash(i + 9) - 0.5);
  vapor.setAttribute('position', new T.Float32BufferAttribute(particles, 3));
  const seconds = { value: 0 },
    screen = { value: 1 };
  const mist = new T.ShaderMaterial({
    uniforms: { seconds, screen },
    depthWrite: false,
    transparent: true,
    vertexShader: `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    uniform float seconds,screen;
    varying float fade;
    void main(){
      float t=fract(position.x+seconds*.38);
      float drift=sin(seconds*1.1+position.x*6.)*.37+t*.8;
      vec3 local=vec3(position.y*(.14+1.5*t)+drift*t,6.31+t*2.9,position.z*t*1.24);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(local,1.);
      gl_PointSize=min(160.,screen*projectionMatrix[1][1]*(.16+t*.85)/max(1.,gl_Position.w));
      fade=(1.-t)*(.058+.07*pow(.5+.5*sin(seconds*1.85),3.));
      #include <logdepthbuf_vertex>
    }`,
    fragmentShader: `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    varying float fade;
    void main(){
      #include <logdepthbuf_fragment>
      vec2 uv=gl_PointCoord*2.-1.;
      gl_FragColor=vec4(.89,.93,.99,fade*exp(-3.8*dot(uv,uv)));
      #include <colorspace_fragment>
    }`,
  });
  const plume = new T.Points(vapor, mist);
  plume.frustumCulled = false;
  plume.renderOrder = 4;
  const halo = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { night: e.snowCover.night },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 v;
      void main(){
        v=uv*2.-1.;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        pos.z+=.74;pos.xy+=v*1.32;
        gl_Position=projectionMatrix*pos;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float night;
      varying vec2 v;
      void main(){
        #include <logdepthbuf_fragment>
        gl_FragColor=vec4(1.,.72,.33,night*.105*exp(-4.5*dot(v,v)));
        #include <colorspace_fragment>
      }`,
  });
  const aura = new T.Mesh(new T.PlaneGeometry(0.01, 0.01), halo);
  aura.position.y = 4.41;
  aura.renderOrder = 5;
  group.add(frameMesh, glass, plume, aura);
  for (const child of group.children) child.raycast = () => {};
  let last = -1;
  return {
    group,
    update(camera: T.Camera) {
      group.visible =
        e.settings.buildings &&
        e.landmarks.visible &&
        camera.position.distanceToSquared(group.position) < 120 ** 2;
      if (!group.visible) return;
      const minute = Math.floor(e.clock.hour * 60);
      if (last !== minute) {
        last = minute;
        dialFace.paint(minute / 60);
      }
      seconds.value = performance.now() * 0.001;
      screen.value = e.renderer.domElement.height;
      bronze.emissive
        .setRGB(0.009, 0.004, 0.002)
        .multiplyScalar(e.snowCover.night.value);
    },
    dispose() {
      group.removeFromParent();
      for (const m of [glass, frameMesh]) m.dispose();
      for (const m of [glass, frameMesh, plume, aura]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      dialFace.texture.dispose();
    },
  };
}
