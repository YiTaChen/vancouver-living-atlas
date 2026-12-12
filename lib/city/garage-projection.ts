import { Matrix3, Mesh, Vector3 } from 'three';
import { makeStreetCar, streetCar, type StreetCarId } from './street-fleet';

const clamp = (x: number) => Math.max(0, Math.min(1, x));
function ramp(x: number) {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
}
// Work in linear light. Keep the shoulder soft to preserve highlights on pearl whites.
const srgb = new Uint8ClampedArray(16384);
for (let i = 0; i < srgb.length; i++) {
  let v = i / 4096;
  if (v > 0.57) v = 1 - 0.43 / (1 + (v - 0.57) / 0.43);
  srgb[i] =
    255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
}
const encode = (x: number) =>
  srgb[Math.min(16383, Math.max(0, (x * 4096) | 0))];

// Bake shell and four separately posed wheels into one CPU-only vertex stream.
function captureCar(id: StreetCarId, paint: number) {
  const vehicle = makeStreetCar(id, paint);
  let vertexCount = 0,
    indexCount = 0;
  const meshes: Mesh[] = [];
  vehicle.group.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    meshes.push(mesh);
    const n = mesh.geometry.attributes.position.count;
    vertexCount += n;
    indexCount += mesh.geometry.index?.count ?? n;
  });
  const vertices = new Float32Array(vertexCount * 12),
    indices = new Uint32Array(indexCount);
  let v = 0,
    k = 0;
  const p = new Vector3(),
    n = new Vector3(),
    normalMatrix = new Matrix3();
  try {
    vehicle.group.updateMatrixWorld(true);
    for (const mesh of meshes) {
      const geo = mesh.geometry,
        { position, normal, color, fleetFinish } = geo.attributes;
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      const base = v / 12;
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        n.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix);
        vertices[v++] = p.x;
        vertices[v++] = p.y;
        vertices[v++] = p.z;
        vertices[v++] = n.x;
        vertices[v++] = n.y;
        vertices[v++] = n.z;
        vertices[v++] = color.getX(i);
        vertices[v++] = color.getY(i);
        vertices[v++] = color.getZ(i);
        vertices[v++] = fleetFinish.getX(i);
        vertices[v++] = fleetFinish.getY(i);
        vertices[v++] = fleetFinish.getZ(i);
      }
      if (geo.index) {
        for (let i = 0; i < geo.index.count; i++)
          indices[k++] = base + geo.index.getX(i);
      } else for (let i = 0; i < position.count; i++) indices[k++] = base + i;
    }
  } finally {
    vehicle.dispose();
  }
  return {
    vertices,
    indices,
  };
}

// Studio cyclorama with a warm wall wash to the left and a cool satin floor.
function backdrop(width: number, height: number) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const keys = Float32Array.from({ length: width }, (_, col) =>
    Math.exp(-(((col + 0.5) / width - 0.38) ** 2) * 6),
  );
  for (let row = 0; row < height; row++) {
    const y = (row + 0.5) / height;
    const wall = Math.exp(-((y - 0.56) ** 2) * 11);
    const floor = ramp((y - 0.47) * 6);
    for (let col = 0; col < width; col++) {
      const x = (col + 0.5) / width;
      const key = keys[col];
      const glow =
        (48 + 58 * key) *
        (wall * (1 - floor) + floor * (1.18 - 0.7 * (y - 0.63)));
      const tone = 16 + 14 * key + glow;
      const offset = (row * width + col) * 4;
      pixels[offset] = tone + 8 * (1 - x);
      pixels[offset + 1] = tone + 13;
      pixels[offset + 2] = tone + 16 + 9 * x;
      pixels[offset + 3] = 255;
    }
  }
  return pixels;
}

/** Perspective product view with deferred shading and 4-sample visibility.
 * The default RGBA output remains compositable for contact sheets. No DOM,
 * renderer or second WebGL context is needed. This is idle between requests. */
export function garageProjection(
  id: StreetCarId,
  paint: number,
  fullWidth: number,
  fullHeight: number,
) {
  let width = fullWidth,
    height = fullHeight;
  const { vertices: verts, indices: faces } = captureCar(id, paint);
  const spec = streetCar(id),
    count = verts.length / 12;
  const sx = new Float32Array(count),
    sy = new Float32Array(count),
    iw = new Float32Array(count);
  const nx = new Float32Array(count),
    nz = new Float32Array(count);
  const invArea = new Float32Array(faces.length / 3);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const owner = new Uint32Array(width * height * 4);
  const depth = new Float32Array(owner.length);
  let studio: Uint8ClampedArray | undefined,
    preview: Uint8ClampedArray | undefined;
  const target = spec.height * 0.49,
    distance = 13.35,
    elevation = 0.082;
  const c = Math.cos(elevation),
    s = Math.sin(elevation);
  const eyeY = target + distance * s;
  let scale = 1,
    originX = 0,
    originY = 0,
    ca = 0,
    sa = 0;

  function project(angle: number) {
    ca = Math.cos(angle);
    sa = Math.sin(angle);
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (let i = 0, j = 0; i < count; i++, j += 12) {
      const a = verts[j],
        b = verts[j + 1] - target,
        d = verts[j + 2];
      const q = a * sa + d * ca;
      const w = 1 / (1 - (q * c + b * s) / distance);
      iw[i] = w;
      sx[i] = (a * ca - d * sa) * w;
      sy[i] = (q * s - b * c) * w;
      nx[i] = verts[j + 3] * ca - verts[j + 5] * sa;
      nz[i] = verts[j + 3] * sa + verts[j + 5] * ca;
      left = Math.min(left, sx[i]);
      right = Math.max(right, sx[i]);
      top = Math.min(top, sy[i]);
      bottom = Math.max(bottom, sy[i]);
    }
    scale = Math.min(
      (width * 0.88) / (right - left),
      (height * 0.77) / (bottom - top),
      height * 0.412,
    );
    originX = width * 0.5 - (left + right) * 0.5 * scale;
    originY = height * 0.487 - (top + bottom) * 0.5 * scale;
    for (let i = 0; i < count; i++) {
      sx[i] = sx[i] * scale + originX;
      sy[i] = sy[i] * scale + originY;
    }
  }

  // Only shade visible samples. Reciprocal depth is linear in screen space.
  function raster(samples: number, mirror = false) {
    const stride = width * samples;
    const limit = stride * height * samples;
    owner.fill(0, 0, limit);
    depth.fill(0, 0, limit);
    for (let f = 0; f < faces.length; f += 3) {
      const a = faces[f],
        b = faces[f + (mirror ? 2 : 1)],
        d = faces[f + (mirror ? 1 : 2)];
      const bx = sx[b] - sx[a],
        by = sy[b] - sy[a],
        dx = sx[d] - sx[a],
        dy = sy[d] - sy[a];
      const area = by * dx - bx * dy;
      if (area <= 1e-7) continue;
      const reciprocal = 1 / area;
      invArea[f / 3] = reciprocal;
      const left = Math.max(
        0,
        Math.ceil(Math.min(sx[a], sx[b], sx[d]) * samples - 0.5),
      );
      const right = Math.min(
        stride - 1,
        Math.floor(Math.max(sx[a], sx[b], sx[d]) * samples - 0.5),
      );
      const top = Math.max(
        0,
        Math.ceil(Math.min(sy[a], sy[b], sy[d]) * samples - 0.5),
      );
      const bottom = Math.min(
        height * samples - 1,
        Math.floor(Math.max(sy[a], sy[b], sy[d]) * samples - 0.5),
      );
      const u = (left + 0.5) / samples - sx[a];
      const wbStep = -dy / samples,
        wdStep = by / samples;
      const bz = (iw[b] - iw[a]) * reciprocal,
        dz = (iw[d] - iw[a]) * reciprocal;
      for (let iy = top; iy <= bottom; iy++) {
        const v = (iy + 0.5) / samples - sy[a];
        let wb = dx * v - dy * u,
          wd = by * u - bx * v;
        for (
          let ix = left, p = iy * stride + left;
          ix <= right;
          ix++, p++, wb += wbStep, wd += wdStep
        ) {
          if (wb < 0 || wd < 0 || wb + wd > area) continue;
          const z = iw[a] + wb * bz + wd * dz;
          if (z <= depth[p]) continue;
          depth[p] = z;
          owner[p] = f + 1;
        }
      }
    }
  }

  // The polished floor uses a low-resolution mirror pass of the same mesh.
  // Render with the plane at y=0, reverse the winding and filter the result.
  const mirrorWidth = Math.ceil(fullWidth / 4),
    mirrorHeight = Math.ceil(fullHeight / 4);
  const mirror = new Float32Array(mirrorWidth * mirrorHeight * 4);
  function floorReflection() {
    const savedWidth = width,
      savedHeight = height;
    width = mirrorWidth;
    height = mirrorHeight;
    for (let i = 0, j = 0; i < count; i++, j += 12) {
      const a = verts[j],
        b = -verts[j + 1] - target,
        d = verts[j + 2];
      const q = a * sa + d * ca;
      iw[i] = 1 / (1 - (q * c + b * s) / distance);
      sx[i] = (originX + (a * ca - d * sa) * iw[i] * scale) * 0.25;
      sy[i] = (originY + (q * s - b * c) * iw[i] * scale) * 0.25;
    }
    raster(1, true);
    mirror.fill(0);
    for (let q = 0; q < width * height; q++) {
      const face = owner[q] - 1;
      if (face < 0) continue;
      const vertex = faces[face] * 12,
        w = clamp(0.8 - verts[vertex + 1] * 0.77);
      const p = q * 4;
      mirror[p] = encode(verts[vertex + 6] * 0.63) * w;
      mirror[p + 1] = encode(verts[vertex + 7] * 0.63) * w;
      mirror[p + 2] = encode(verts[vertex + 8] * 0.63) * w;
      mirror[p + 3] = w;
    }
    // Three separable box filters approximate the broad satin reflection.
    const temp = depth;
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < height; y++)
        for (let i = 0; i < width * 4; i++) {
          const p = y * width * 4 + i;
          temp[p] =
            ((i < 4 ? 0 : mirror[p - 4]) +
              mirror[p] +
              (i >= width * 4 - 4 ? 0 : mirror[p + 4])) /
            3;
        }
      const stride = width * 4;
      for (let i = 0; i < width * height * 4; i++) {
        mirror[i] =
          ((i < stride ? 0 : temp[i - stride]) +
            temp[i] +
            (i + stride >= width * height * 4 ? 0 : temp[i + stride])) /
          3;
      }
    }
    width = savedWidth;
    height = savedHeight;
  }

  let red = 0,
    green = 0,
    blue = 0;
  function shade(f: number, x: number, y: number) {
    const a = faces[f],
      b = faces[f + 1],
      d = faces[f + 2];
    const u = x - sx[a],
      v = y - sy[a],
      k = invArea[f / 3];
    let wb = ((sx[d] - sx[a]) * v - (sy[d] - sy[a]) * u) * k;
    let wd = ((sy[b] - sy[a]) * u - (sx[b] - sx[a]) * v) * k;
    let wa = (1 - wb - wd) * iw[a];
    wb *= iw[b];
    wd *= iw[d];
    const depthScale = 1 / (wa + wb + wd);
    wa *= depthScale;
    wb *= depthScale;
    wd *= depthScale;
    const ai = a * 12,
      bi = b * 12,
      di = d * 12;
    let normalX = nx[a] * wa + nx[b] * wb + nx[d] * wd;
    let normalY = verts[ai + 4] * wa + verts[bi + 4] * wb + verts[di + 4] * wd;
    let normalZ = nz[a] * wa + nz[b] * wb + nz[d] * wd;
    const normalScale =
      1 /
      Math.sqrt(
        normalX * normalX + normalY * normalY + normalZ * normalZ + 1e-15,
      );
    normalX *= normalScale;
    normalY *= normalScale;
    normalZ *= normalScale;
    const px = (x - originX) / scale,
      py = (y - originY) / scale;
    const invDistance = 1 / Math.sqrt(px * px + py * py + distance * distance);
    const vx = -px * invDistance,
      vy = (distance * s + py * c) * invDistance,
      vz = (distance * c - py * s) * invDistance;
    const hx = px * depthScale,
      hy = verts[ai + 1] * wa + verts[bi + 1] * wb + verts[di + 1] * wd;
    const hz = distance * c - (distance * c - py * s) * depthScale;
    const dot = clamp(vx * normalX + vy * normalY + vz * normalZ);
    const rx = 2 * dot * normalX - vx,
      ry = 2 * dot * normalY - vy,
      rz = 2 * dot * normalZ - vz;
    const paint = verts[ai + 9],
      rough = verts[ai + 10],
      metal = verts[ai + 11];
    const glass =
      hy > spec.belt - 0.075 &&
      paint === 0 &&
      rough < 0.165 &&
      metal > 0.24 &&
      metal < 0.55 &&
      verts[ai + 8] < 0.25;
    const r = verts[ai + 6] * wa + verts[bi + 6] * wb + verts[di + 6] * wd;
    const g = verts[ai + 7] * wa + verts[bi + 7] * wb + verts[di + 7] * wd;
    const bCol = verts[ai + 8] * wa + verts[bi + 8] * wb + verts[di + 8] * wd;

    // Intersect the reflected sight line with a ceiling softbox and a pair
    // of long strip lights on the walls. Keep the edge width finish-dependent.
    const soft = 0.095 + rough * rough * 4.1;
    const ceiling = (4.9 - hy) / Math.max(0.01, ry);
    const tx = hx + rx * ceiling,
      tz = hz + rz * ceiling;
    const roof =
      ramp((1.17 - Math.abs(tz + 0.53 * tx + 0.38)) / soft) *
      ramp((5.4 - Math.abs(tx)) / soft);
    const topStrip =
      ramp((0.35 - Math.abs(tz + 0.53 * tx + 2.28)) / soft) *
      ramp((4.3 - Math.abs(tx)) / soft);
    const side = (4.1 - hx * Math.sign(rx)) / Math.max(0.01, Math.abs(rx));
    const wy = hy + ry * side,
      wz = hz + rz * side;
    const strip =
      ramp((0.45 - Math.abs(wy - 2.12 + 0.16 * wz)) / soft) *
      ramp((5.1 - Math.abs(wz)) / soft);
    const pin =
      ramp((0.15 - Math.abs(wy - 2.78 + 0.16 * wz)) / soft) *
      ramp((4.6 - Math.abs(wz)) / soft);
    const wallWash = ramp((2.7 - Math.abs(wy - 3.45)) / 2.7);
    const sky = ramp((ry + 0.35) * 1.32);
    const gloss = (1 - rough) * (1 - rough);
    const panel =
      hy + (ry * (4.7 - hz * Math.sign(rz))) / Math.max(0.01, Math.abs(rz));
    const hor = ramp((0.38 - Math.abs(panel - 1.52 - 0.1 * hx)) / soft);
    // Lower reflector cards spread a muted gradient along the sill and
    // brake discs. Their reflected position changes with the view and rake.
    const bounce =
      ramp((0.95 - Math.abs(wy + 0.29 + 0.18 * wz)) / 0.95) *
      ramp((5.7 - Math.abs(wz)) / 2.6);
    const box =
      gloss *
      (3.9 * roof +
        5.8 * topStrip +
        4.1 * strip +
        7 * pin +
        2 * hor +
        0.72 * bounce);
    const ambient =
      0.012 + 0.31 * sky + 0.36 * wallWash + 0.29 * ramp((-ry - 0.28) * 2.4);
    const fresnel = 1 - dot;
    const edge = fresnel * fresnel * fresnel * fresnel * fresnel;
    const coat = glass ? 0.055 : paint ? 0.047 : 0.028;
    const film = (coat + edge * (1 - coat)) * (0.1 + 0.9 * gloss);
    const windowTint = ramp(
      (hy - spec.belt + 0.01) / (spec.height - spec.belt),
    );
    const horizon = ramp((0.11 - Math.abs(ry - 0.02)) / soft);
    const sweep = ramp((1.55 - Math.abs(hx + 0.38 * hz - 0.14)) / 1.55);
    let highlight =
      (box * (film + 0.105 * paint) +
        ambient * film +
        gloss * 0.27 * horizon * sweep) *
      (glass ? 0.18 + 0.71 * windowTint : 1);
    if (glass) {
      // Trace the tint toward the front seat backs in local car space. The
      // headrests only attenuate transmitted skylight, never the reflections.
      const localX = hx * ca + hz * sa,
        localZ = hz * ca - hx * sa;
      const dirX = vx * ca + vz * sa,
        dirZ = vz * ca - vx * sa;
      const seat = spec.cabin[2] - (spec.cabin[2] - spec.cabin[1]) * 0.405;
      const pane = spec.height - spec.belt;
      const windowY = (hy - spec.belt) / pane;
      const sight = ramp(0.5 + 0.56 * dirX - 0.22 * dirZ);
      let transmission = 0.029 + 0.072 * sight + 0.025 * ramp(0.5 + 0.8 * rx);
      for (let side = -1; side <= 1; side += 2) {
        const dx = localX - side * spec.width * 0.208,
          dz = localZ - seat;
        const t = Math.max(
          0,
          (dx * dirX + dz * dirZ) / (dirX * dirX + dirZ * dirZ + 0.001),
        );
        const py = (hy - spec.belt - vy * t) / pane;
        const lateral = (dx - t * dirX) ** 2 + (dz - t * dirZ) ** 2;
        const edge = Math.max(0, Math.abs(py - 0.352) - 0.099);
        const head = ramp((0.034 - lateral - edge * edge * 4.8) / 0.013);
        const back =
          ramp((0.072 - lateral) / 0.022) *
          ramp((0.236 - py - lateral * 1.14) / 0.069);
        transmission *= 1 - Math.max(0.72 * head, 0.835 * back);
      }
      const roofShade = ramp((0.905 - windowY) * 5.4);
      const dashShade = 0.28 + 0.72 * ramp(windowY * 4);
      highlight += transmission * roofShade * dashShade;
    }
    const key = clamp(-0.55 * normalX + 0.74 * normalY + 0.4 * normalZ);
    const fill = clamp(0.61 * normalX + 0.5 * normalY - 0.59 * normalZ);
    const rim = clamp(0.84 * normalY - 0.5 * normalZ);
    const occlusion = 0.31 + 0.69 * ramp(hy * 2.95);
    const belt = ramp((hy - 0.15) / (0.82 * spec.belt));
    const sideLight =
      1 + paint * (belt - 0.65) * 0.79 * (1 - Math.abs(normalY));
    const localWash = 0.66 + 0.55 * ramp(0.48 - 0.29 * hx + 0.14 * hz);
    const kicker =
      ramp((1.37 - Math.abs(hx + 0.12 * hz - 1.72)) / 1.37) *
      (0.21 + 0.39 * belt);
    const diffuse =
      (0.215 +
        0.21 * normalY +
        1.12 * key +
        0.37 * fill +
        0.29 * rim +
        0.8 * kicker) *
      occlusion *
      localWash *
      sideLight;
    const lamp = rough < 0.2 && (metal < 0.14 || (metal < 0.42 && bCol > 0.6));
    const shade =
      (glass ? 0.15 : 1) *
        (1 - metal * 0.54) *
        diffuse *
        (1 - 0.29 * paint * ramp((r + g + bCol - 1.48) / 1.15)) +
      metal * (ambient + box) * (0.84 - paint * 0.47) +
      (lamp ? 1.22 : 0);
    const reflection = highlight * occlusion;
    const chill = glass ? 0.063 : 0;
    red = encode(r * shade + reflection * (0.92 - chill));
    green = encode(g * shade + reflection * 0.99);
    blue = encode(bCol * shade + reflection * (1.08 + chill));
  }

  // Project the ground onto the same pinhole camera, so each contact patch
  // stays directly below its tyre, even on the far side during a full turn.
  function floorShadow(px: number, py: number) {
    const hit = eyeY / (distance * s + py * c);
    if (hit < 0.5 || hit > 1.52) return 0;
    const gx = px * hit,
      gz = distance * c - (distance * c - py * s) * hit;
    const x = Math.abs(gx * ca + gz * sa),
      z = gz * ca - gx * sa;
    const dx = Math.max(0, x - spec.width * 0.34),
      dz = Math.max(0, Math.abs(z) - spec.length * 0.375);
    const spread = dx * dx + dz * dz;
    if (spread > 1.2) return 0;
    const wheelX = x - spec.track,
      wheelZ = Math.abs(z - spec.axleOffset) - spec.axle;
    const tyre = wheelX * wheelX + wheelZ * wheelZ * 0.47;
    const pool =
      0.47 * ramp(1 - spread / 1.2) ** 4 + 0.39 * ramp(1 - spread / 0.49) ** 2;
    const patch =
      0.22 * ramp(1 - tyre / 0.16) ** 2 + 0.5 * ramp(1 - tyre / 0.034);
    return Math.min(0.98, pool + patch);
  }

  function render(angle: number, withBackdrop = false, draft = false) {
    width = draft ? Math.ceil(fullWidth / 2) : fullWidth;
    height = draft ? Math.ceil(fullHeight / 2) : fullHeight;
    if (withBackdrop) {
      if (draft) pixels.set((preview ??= backdrop(width, height)));
      else pixels.set((studio ??= backdrop(width, height)));
    } else pixels.fill(0);
    const samples = draft ? 1 : 2;
    if (withBackdrop && !draft) {
      project(angle);
      floorReflection();
    }
    project(angle);
    raster(samples);
    const stride = width * samples;
    const ids = new Uint32Array(4);
    for (let y = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, p += 4) {
        const q = y * samples * stride + x * samples;
        const f = owner[q];
        const uniform =
          draft ||
          (f === owner[q + 1] &&
            f === owner[q + stride] &&
            f === owner[q + stride + 1]);
        if (uniform && f) {
          shade(f - 1, x + 0.5, y + 0.5);
          pixels[p] = red;
          pixels[p + 1] = green;
          pixels[p + 2] = blue;
          pixels[p + 3] = 255;
          continue;
        }
        let covered = 0,
          sumR = 0,
          sumG = 0,
          sumB = 0;
        if (!uniform) {
          // Shade each visible triangle once at its covered samples' centroid.
          ids[0] = f;
          ids[1] = owner[q + 1];
          ids[2] = owner[q + stride];
          ids[3] = owner[q + stride + 1];
          for (let i = 0; i < 4; i++) {
            const face = ids[i];
            if (!face) continue;
            let u = i & 1,
              v = i >> 1,
              n = 1;
            for (let j = i + 1; j < 4; j++) {
              if (ids[j] !== face) continue;
              ids[j] = 0;
              u += j & 1;
              v += j >> 1;
              n++;
            }
            shade(face - 1, x + 0.25 + (0.5 * u) / n, y + 0.25 + (0.5 * v) / n);
            covered += n;
            sumR += red * n;
            sumG += green * n;
            sumB += blue * n;
          }
          if (covered === 4) {
            pixels[p] = sumR * 0.25;
            pixels[p + 1] = sumG * 0.25;
            pixels[p + 2] = sumB * 0.25;
            pixels[p + 3] = 255;
            continue;
          }
        }
        const shadow = floorShadow(
          (x + 0.5 - originX) / scale,
          (y + 0.5 - originY) / scale,
        );
        if (withBackdrop && !draft) {
          const index = ((y >> 2) * mirrorWidth + (x >> 2)) * 4;
          if (mirror[index + 3] > 0.002) {
            const fx = (x & 3) * 0.25,
              fy = (y & 3) * 0.25;
            const ix = x + 4 < width ? 4 : 0;
            const iy = y + 4 < height ? 4 * mirrorWidth : 0;
            const a = 0.31 * (1 - fx) * (1 - fy),
              b = 0.31 * fx * (1 - fy),
              d = 0.31 * (1 - fx) * fy,
              e = 0.31 * fx * fy;
            const amount =
              mirror[index + 3] * a +
              mirror[index + 3 + ix] * b +
              mirror[index + 3 + iy] * d +
              mirror[index + 3 + ix + iy] * e;
            for (let i = 0; i < 3; i++)
              pixels[p + i] =
                pixels[p + i] * (1 - amount) +
                mirror[index + i] * a +
                mirror[index + i + ix] * b +
                mirror[index + i + iy] * d +
                mirror[index + i + ix + iy] * e;
          }
        }
        if (!shadow && uniform) continue;
        const alpha = withBackdrop ? 1 : shadow;
        const behind = withBackdrop ? 1 - shadow : 0;
        let r = pixels[p] * behind + shadow * 3;
        let g = pixels[p + 1] * behind + shadow * 6;
        let b = pixels[p + 2] * behind + shadow * 10;
        let a = alpha;
        if (!uniform) {
          const exposed = 4 - covered;
          const sumA = covered + alpha * exposed;
          r = (r * exposed + sumR) / sumA;
          g = (g * exposed + sumG) / sumA;
          b = (b * exposed + sumB) / sumA;
          a = sumA * 0.25;
        } else if (!withBackdrop) {
          r = 3;
          g = 6;
          b = 10;
        }
        pixels[p] = r;
        pixels[p + 1] = g;
        pixels[p + 2] = b;
        pixels[p + 3] = 255 * a;
      }
    }
    return draft ? pixels.subarray(0, 4 * width * height) : pixels;
  }
  return {
    render,
    dispose() {
      studio = undefined;
      preview = undefined;
    },
  };
}
