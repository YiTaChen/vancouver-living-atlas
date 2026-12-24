// North plaza, in the courthouse's local frame. +Z points towards Georgia.
export const gallerySite = {
  name: 'Art Gallery',
  x: 582.071,
  y: 30.689,
  z: 311.071,
  scale: 2.29,
};
export const galleryYaw = Math.PI * 0.75;
export const booths = [
  [-18.6, 1, 0.67],
  [18.9, -1, -0.84],
];
export const littleFirs = [
  [-13.8, -10, 6.45],
  [-16.8, -9.3, 4],
  [-11.35, -11.8, 3.2],
  [14.8, -9.8, 5.3],
  [17.2, -8.8, 3.2],
];
export const seating = [
  [-16, 9.4, 0.42],
  [-19.5, 11.8, -1.1],
  [15, 6, 1.6],
  [18.45, 8.8, -0.3],
];
export const maples = [
  [-26, 16],
  [-25, 4],
  [-26, -9],
  [-25, -20],
  [25, 17],
  [26, 6],
  [25, -7],
  [26, -18],
];
export const posts = [
  [-16.75, 13.25],
  [-14, -4.2],
  [14, 12.3],
  [14, -5.5],
];
export const wall = -32.4;

export function plazaWorld(x: number, z: number) {
  return [
    gallerySite.x + (z - x) * Math.SQRT1_2,
    gallerySite.z - (x + z) * Math.SQRT1_2,
  ] as const;
}
const boxes = booths.map(([x, z, a]) => [x, z, Math.cos(a), Math.sin(a)]);
const circles = [
  ...littleFirs.map(([x, z, h]) => [x, z, h * 0.31]),
  ...maples.map(([x, z]) => [x, z, 0.27]),
  ...posts.map(([x, z]) => [x, z, 0.085]),
  ...seating.map(([x, z]) => [x, z, 1.24]),
];
export function galleryBlocked(
  wx: number,
  wz: number,
  r: number,
  detail: boolean,
  facade: boolean,
) {
  const u = wx - gallerySite.x,
    v = wz - gallerySite.z;
  if (Math.abs(u) > 60 || Math.abs(v) > 60) return false;
  if (u * u + v * v < (r + (detail ? 7.65 : 4.1)) ** 2) return true;
  if (!detail) return false;
  const x = (-u - v) * Math.SQRT1_2,
    z = (u - v) * Math.SQRT1_2;
  if (
    facade &&
    z > wall - 10 - r &&
    ((Math.abs(x) < 32.78 + r && z < wall + 1.84 + r) ||
      (Math.abs(x) < 12.15 + r && z < wall + 13.8 + r))
  )
    return true;
  for (const [px, pz, c, s] of boxes) {
    const dx = x - px,
      dz = z - pz;
    if (
      Math.abs(c * dx - s * dz) < 2.47 + r &&
      Math.abs(s * dx + c * dz) < 1.76 + r
    )
      return true;
  }
  for (const [px, pz, radius] of circles)
    if ((x - px) ** 2 + (z - pz) ** 2 < (r + radius) ** 2) return true;
  return false;
}

// Only the old courthouse occupies this rotated rectangle. Keep the original
// geometry intact for travel, destruction, shadows and the ordinary city.
export const galleryVolume = /* glsl */ `
  uniform float uGallery;
  bool inGallery(vec2 xz){
    vec2 d=xz-vec2(${gallerySite.x},${gallerySite.z});
    vec2 q=vec2(-d.x-d.y,d.x-d.y)*.70710678;
    return abs(q.x)<32.5 && q.y> -64. && q.y< -22.;
  }
`;
