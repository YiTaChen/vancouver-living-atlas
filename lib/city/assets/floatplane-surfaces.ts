import * as THREE from 'three';

type Point = readonly [number, number, number];

/** Loft a series of sections, preserving smooth lighting across painted panels.
 * Paint boundaries lie on mesh edges and remain sharp without decals or textures. */
function paintedSections(
  sections: Point[][],
  paint: (section: number, edge: number) => number,
  reversed = false,
) {
  const positions = sections.flat(2);
  const ring = sections[0].length;
  const indices: number[] = [];
  const colours: number[] = [];
  const tint = new THREE.Color();
  function triangle(a: number, b: number, c: number, colour: number) {
    if (reversed) indices.push(a, c, b);
    else indices.push(a, b, c);
    tint.setHex(colour);
    for (let n = 0; n < 3; n++) colours.push(tint.r, tint.g, tint.b);
  }
  for (let s = 0; s < sections.length - 1; s++) {
    for (let e = 0; e < ring; e++) {
      const a = s * ring + e,
        b = s * ring + ((e + 1) % ring);
      const colour = paint(s, e);
      triangle(a, b, b + ring, colour);
      triangle(a, b + ring, a + ring, colour);
    }
  }
  const last = (sections.length - 1) * ring;
  for (let i = 1; i < ring - 1; i++) {
    triangle(0, i + 1, i, paint(0, 0));
    triangle(last, last + i, last + i + 1, paint(sections.length - 2, 0));
  }
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  indexed.setIndex(indices);
  indexed.computeVertexNormals();
  const mesh = indexed.toNonIndexed();
  indexed.dispose();
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return mesh;
}

/** Metres, forward -Z. The cambered main skin, metal leading edge, inset flap
 * hinge and wraparound tip paint share one continuous wing. */
export function floatplaneWing(side: number, tip: number, band: number) {
  // Span, chord, chord centre Z, airfoil baseline Y.
  const sections = [
    [0, 2.72, -0.67, 3.06],
    [2.6, 2.55, -0.58, 3.08],
    [5.8, 2.1, -0.36, 3.18],
    [6.38, 1.98, -0.31, 3.21],
    [6.49, 1.96, -0.3, 3.215],
    [6.69, 1.89, -0.28, 3.225],
    [7.02, 1.76, -0.25, 3.25],
    [7.4, 1.52, -0.18, 3.27],
    [7.58, 1.14, -0.1, 3.28],
    [7.64, 0.72, -0.06, 3.28],
  ];
  const ring = [
    [-0.5, 0.02],
    [-0.446, 0.072],
    [-0.14, 0.105],
    [0.23, 0.065],
    [0.252, 0.057],
    [0.5, 0],
    [0.25, -0.019],
    [-0.13, -0.029],
    [-0.44, -0.022],
  ];
  const points = sections.map(([x, chord, z, y]) =>
    ring.map(([offset, camber]): Point => [
      side * x,
      y + camber * chord,
      z + offset * chord,
    ]),
  );
  return paintedSections(
    points,
    (s, e) => {
      if (s >= 5 || s === 3) return s === 3 ? band : tip;
      if (e === 0 || e === 8) return 0xb9c7c7;
      if (e === 3 && s > 0) return 0x9ba9a6;
      if (e === 4) return 0xdddcd0;
      return 0xf1ecdf;
    },
    side < 0,
  );
}

/** High foredeck and hard chines meet the water ahead of a recessed planing
 * step. The aft keel rises towards the water rudder. Datum is the lowest keel. */
export function floatplanePontoon() {
  // Z, half beam, keel height, deck height.
  const sections = [
    [-4.09, 0.015, 0.4, 0.48],
    [-3.76, 0.26, 0.2, 0.65],
    [-2.96, 0.43, 0.025, 0.64],
    [-2.2, 0.45, 0, 0.62],
    [-0.42, 0.45, 0, 0.62],
    [-0.38, 0.435, 0.14, 0.62],
    [1.55, 0.34, 0.22, 0.61],
    [2.37, 0.2, 0.31, 0.58],
    [2.66, 0.075, 0.39, 0.54],
  ];
  const ring = [
    [0, 1],
    [-0.85, 0.97],
    [-1, 0.69],
    [-0.98, 0.52],
    [-0.93, 0.46],
    [0, 0],
    [0.93, 0.46],
    [0.98, 0.52],
    [1, 0.69],
    [0.85, 0.97],
  ];
  const points = sections.map(([z, width, keel, deck]) =>
    ring.map(([x, y]): Point => [x * width, keel + y * (deck - keel), z]),
  );
  const finishes = [
    0xc4cec9, 0xb1c1bf, 0x9aacaf, 0x566e74, 0x68818a, 0x68818a, 0x566e74,
    0x9aacaf, 0xb1c1bf, 0xc4cec9,
  ];
  return paintedSections(points, (_s, edge) => finishes[edge]);
}

/** Opaque smoked glazing picks up the active sky and ground colours as the
 * observer moves. Uses the scene light in the existing PBR draw, including at
 * night and on tiers without an environment texture. */
export function finishFloatplaneGlass(material: THREE.MeshStandardMaterial) {
  // oxlint-disable-next-line typescript/unbound-method
  const previous = material.onBeforeCompile;
  // oxlint-disable-next-line typescript/unbound-method
  const previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
#if NUM_HEMI_LIGHTS > 0
vec3 paneReflection = reflect(-geometryViewDir, normal);
float reflectedSky = smoothstep(-0.12, 0.38, dot(paneReflection, hemisphereLights[0].direction));
float paneEdge = 1.0 - saturate(dot(normal, geometryViewDir));
reflectedLight.indirectSpecular += mix(hemisphereLights[0].groundColor * 0.36,
  hemisphereLights[0].skyColor, reflectedSky) * (0.032 + 0.18 * paneEdge * paneEdge);
#endif`,
    );
  };
  material.customProgramCacheKey = () =>
    previousKey.call(material) + '/floatplane-glass-v1';
}
