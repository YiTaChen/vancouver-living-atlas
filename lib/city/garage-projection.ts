import * as THREE from 'three';
import { buildStreetBody } from './assets/street-car';
import { streetCar, type StreetCarId } from './street-car-specs';

/** A tiny orthographic turntable. Rasterise the actual NPC mesh on demand,
 * without taking a second WebGL context or starting an idle animation loop. */
export function garageProjection(
  id: StreetCarId,
  paint: number,
  width: number,
  height: number,
) {
  const geometry = buildStreetBody(streetCar(id), 'near', paint);
  const pos = geometry.getAttribute('position'),
    colors = geometry.getAttribute('color');
  const finish = geometry.getAttribute('fleetFinish');
  const indices = geometry.index!.array;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const depth = new Float32Array(width * height);
  const x = new Float32Array(pos.count),
    y = new Float32Array(pos.count),
    z = new Float32Array(pos.count);
  const color = new THREE.Color();
  // Looking slightly down onto the bonnet keeps both the glazing and wheels in view.
  const elevation = 0.24,
    c = Math.cos(elevation),
    s = Math.sin(elevation);
  const light = new THREE.Vector3(-0.37, 0.82, 0.46).normalize();
  const half = light
    .clone()
    .add(new THREE.Vector3(0, 0, 1))
    .normalize();
  function render(angle: number) {
    const ax = Math.cos(angle),
      az = Math.sin(angle);
    pixels.fill(0);
    depth.fill(-Infinity);
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i),
        b = pos.getY(i),
        d = pos.getZ(i),
        q = a * az + d * ax;
      x[i] = a * ax - d * az;
      y[i] = q * s - b * c;
      z[i] = q * c + b * s;
      left = Math.min(left, x[i]);
      right = Math.max(right, x[i]);
      top = Math.min(top, y[i]);
      bottom = Math.max(bottom, y[i]);
    }
    const scale = Math.min(
      (width * 0.88) / (right - left),
      (height * 0.81) / (bottom - top),
      height * 0.373,
    );
    for (let i = 0; i < x.length; i++) {
      x[i] = width * 0.5 + (x[i] - (left + right) / 2) * scale;
      y[i] = height * 0.491 + (y[i] - (top + bottom) / 2) * scale;
      z[i] *= scale;
    }
    for (let n = 0; n < indices.length; n += 3) {
      const a = indices[n],
        b = indices[n + 1],
        d = indices[n + 2];
      const bx = x[b] - x[a],
        by = y[b] - y[a],
        bz = z[b] - z[a],
        dx = x[d] - x[a],
        dy = y[d] - y[a],
        dz = z[d] - z[a];
      const nz = by * dx - bx * dy;
      if (nz <= 0.0001) continue; // Outside faces only, like the city camera.
      const nx = bz * dy - by * dz,
        ny = bz * dx - bx * dz;
      const length = Math.hypot(nx, ny, nz);
      const shade =
        0.52 +
        0.79 *
          Math.max(0, (nx * light.x + ny * light.y + nz * light.z) / length) +
        (0.16 * ny) / length;
      const rough = finish.getY(a);
      const shine =
        (1 - rough) *
        (0.34 *
          Math.pow(
            Math.max(0, (nx * half.x + ny * half.y + nz * half.z) / length),
            19,
          ) +
          0.075 * (1 - nz / length) ** 3);
      color
        .fromBufferAttribute(colors, a)
        .multiplyScalar(shade)
        .addScalar(shine)
        .convertLinearToSRGB();
      const l = Math.max(0, Math.floor(Math.min(x[a], x[b], x[d]))),
        r = Math.min(width - 1, Math.ceil(Math.max(x[a], x[b], x[d])));
      const t = Math.max(0, Math.floor(Math.min(y[a], y[b], y[d]))),
        bottom = Math.min(height - 1, Math.ceil(Math.max(y[a], y[b], y[d])));
      for (let iy = t; iy <= bottom; iy++) {
        for (let ix = l; ix <= r; ix++) {
          const u = ix + 0.5 - x[a],
            v = iy + 0.5 - y[a],
            wb = (dx * v - dy * u) / nz,
            wd = (by * u - bx * v) / nz;
          if (wb < 0 || wd < 0 || wb + wd > 1) continue;
          const value = z[a] + wb * bz + wd * dz;
          const pixel = iy * width + ix;
          if (value <= depth[pixel]) continue;
          depth[pixel] = value;
          const offset = pixel * 4;
          pixels[offset] = color.r * 255;
          pixels[offset + 1] = color.g * 255;
          pixels[offset + 2] = color.b * 255;
          pixels[offset + 3] = 255;
        }
      }
    }
    return pixels;
  }
  return { render, dispose: () => geometry.dispose() };
}
