import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cityModule } from './helpers/city-modules.mjs';

const { addBrocktonFields } = await import(cityModule('brockton-fields'));
const { TerrainPathDraper } = await import(cityModule('terrain-draped-path'));

test('Brockton track, outfields and posts share one opaque terrain draw and follow the slope', () => {
  const land = new THREE.PlaneGeometry(460, 420, 18, 18)
    .rotateX(-Math.PI / 2)
    .translate(275, 0, -1500);
  const grid = land.getAttribute('position');
  const elevation = (x, z) => 14 + 0.025 * (x - 275) + 0.012 * (z + 1500);
  for (let i = 0; i < grid.count; i++)
    grid.setY(i, elevation(grid.getX(i), grid.getZ(i)));
  const terrain = new THREE.Group();
  addBrocktonFields(terrain, new TerrainPathDraper(land));
  assert.equal(terrain.children.length, 1);
  const [mesh] = terrain.children;
  assert.equal(mesh.material.transparent, false);
  assert.equal(mesh.userData.walkSurface, undefined);
  const p = mesh.geometry.getAttribute('position');
  const colours = mesh.geometry.getAttribute('color');
  assert(p.count === colours.count && p.count / 3 < 7500);
  const distinct = new Set();
  let high = 0;
  for (let i = 0; i < p.count; i++) {
    const above = p.getY(i) - elevation(p.getX(i), p.getZ(i));
    assert(above >= -0.17 && above < 8.06, 'grounds and posts stay on terrain');
    if (above > 7.9) high++;
    distinct.add(colours.getX(i));
  }
  assert(high >= 24, 'goalposts at both ends');
  assert(
    distinct.size >= 6,
    'track, turf, pitch and paint remain distinguishable',
  );
});
