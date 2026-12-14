import { planBuildingBodies } from './building-bodies';
import { sampleTerrain } from './geo';
import { BeachGround } from './beach-ground';
import { prospectBluff } from './prospect-bluff';
import { gridHeightField } from './surface-meshing';

// The worker owns only source arrays. No scene, texture or renderer objects.
self.onmessage = ({ data }) => {
  const beach = new BeachGround(data.beachCoast);
  const elevation = (x: number, z: number) =>
    prospectBluff.height(
      x,
      z,
      beach.height(x, z) ?? sampleTerrain(data.elevation, x, z),
    );
  const grid = gridHeightField(elevation);
  data.roadRelief = (x: number, z: number) =>
    prospectBluff.shoreGrade(x, z, grid(x, z));
  const result = planBuildingBodies({ data, elevation });
  const transfer = Object.values(result.attributes).map((a) => a.array.buffer);
  self.postMessage(result, { transfer });
};
