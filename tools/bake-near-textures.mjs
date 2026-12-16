import { createHash } from 'node:crypto';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// First level only. The original Vancouver Living Atlas artwork by YiTaChen
// (see LICENSE and public/materials/city/manifest.json) remains the final level.
// Preserve the leaf quadrants and the neutral matte used by both depth shaders.
// Normal and packed ORM channels are data. Never encode them through lossy YUV.
const sources = {
  leaf: ['textures/trees/leaf-atlas.png', 960, 88],
  bark: ['textures/trees/bark-albedo.png', 384, 89],
  color: ['materials/city/color.png', 1024, 90],
  normal: ['materials/city/normal.png', 512],
  orm: ['materials/city/orm.png', 512],
};

export async function bakeNearTextures(folder) {
  await mkdir(folder, { recursive: true });
  const files = {};
  for (const [key, [path, width, quality]] of Object.entries(sources)) {
    const source = fileURLToPath(new URL('../public/' + path, import.meta.url));
    const bytes = await sharp(source)
      .resize({ width, withoutEnlargement: true })
      .webp(
        quality
          ? { quality, smartSubsample: true, alphaQuality: 100 }
          : { lossless: true },
      )
      .toBuffer();
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    files[key] = `near-${key}-${hash}.webp`;
    await writeFile(join(folder, files[key]), bytes);
  }
  const keep = new Set(Object.values(files));
  for (const name of await readdir(folder)) {
    if (
      /^near-(leaf|bark|color|normal|orm)-[a-f0-9]{16}\.webp$/.test(name) &&
      !keep.has(name)
    )
      await unlink(join(folder, name));
  }
  return files;
}
