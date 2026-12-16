import { createHash } from 'node:crypto';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// Original Vancouver Living Atlas artwork by YiTaChen (see LICENSE and
// public/materials/city/manifest.json). Keep the source PNGs as fallbacks.
// Preserve the leaf quadrants and the neutral matte used by both depth shaders.
// Normal and packed ORM channels are data. Never encode them through lossy YUV.
const sources = {
  leaf: ['textures/trees/leaf-atlas.png', 960, 88],
  bark: ['textures/trees/bark-albedo.png', 384, 89],
  color: ['materials/city/color.png', 1024, 90],
  normal: ['materials/city/normal.png', 512],
  orm: ['materials/city/orm.png', 512],
};

// Only advertise a replacement when every original sample survives decoding.
// This includes the neutral matte used as alpha, all packed channels, and RGB
// under transparent pixels if an atlas gains an explicit alpha channel.
async function exactWebp(source) {
  const image = sharp(source);
  const meta = await image.metadata();
  if (meta.depth !== 'uchar' || meta.hasProfile || meta.space !== 'srgb')
    return;
  const bytes = await image.webp({ lossless: true, effort: 4 }).toBuffer();
  const { data, info } = await sharp(bytes)
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (
    info.width !== meta.width ||
    info.height !== meta.height ||
    info.channels !== meta.channels ||
    !data.equals(await sharp(source).raw().toBuffer())
  )
    return;
  return bytes;
}

async function bakeTextures(folder, level) {
  await mkdir(folder, { recursive: true });
  const files = {};
  for (const [key, [path, width, quality]] of Object.entries(sources)) {
    const source = fileURLToPath(new URL('../public/' + path, import.meta.url));
    const bytes =
      level === 'full'
        ? await exactWebp(source)
        : await sharp(source)
            .resize({ width, withoutEnlargement: true })
            .webp(
              quality
                ? { quality, smartSubsample: true, alphaQuality: 100 }
                : { lossless: true },
            )
            .toBuffer();
    if (!bytes) continue;
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    files[key] = `${level}-${key}-${hash}.webp`;
    await writeFile(join(folder, files[key]), bytes);
  }
  const keep = new Set(Object.values(files));
  for (const name of await readdir(folder)) {
    if (
      name.startsWith(level + '-') &&
      /^(near|full)-(leaf|bark|color|normal|orm)-[a-f0-9]{16}\.webp$/.test(
        name,
      ) &&
      !keep.has(name)
    )
      await unlink(join(folder, name));
  }
  return files;
}

export const bakeNearTextures = (folder) => bakeTextures(folder, 'near');
export const bakeFullTextures = (folder) => bakeTextures(folder, 'full');
