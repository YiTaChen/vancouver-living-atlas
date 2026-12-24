// Serve an explicitly instrumented static build, locally. Never a hosting server.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseVisualQaPort, allowsVisualQaOrigin } from './visual-qa-server-policy.mjs';
const root = resolve('dist/client');
const port = parseVisualQaPort(process.env.VISUAL_QA_PORT);
const label = process.argv[2] || 'baseline';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple result label');
const output = resolve('work/visual-qa', label);
await mkdir(output, { recursive: true });
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const deliveryPackages = [
  'mature-tree-templates', 'rooftop-equipment', 'traffic-car-templates',
  'boardable-bus', 'boardable-metro', 'transit-station-spaces',
  'landmark-entrance-details', 'roof-surface-studies',
  'street-furniture-expansion', 'ground-planting-details',
  'source-fitted-window-variants', 'citizen-character-variants',
];
function isOfflineAssetPath(relative) {
  if (relative === 'boardable-bus/manifest.json') return true;
  if (/^(?:(?:role-materials\/exports|vegetation_ground\/exports|architecture-expansion\/assets|citizen\/runtime-reference)\/[a-z0-9_.-]+\.glb|vegetation_ground\/maps\/leaf_mip_[0-4]_(?:1024|512|256|128|64)\.png)$/.test(relative)) return true;
  const match = /^([a-z0-9-]+)\/exports\/(?:textures\/)?([a-z0-9][a-z0-9_.-]*\.(?:glb|png))$/.exec(relative);
  return !!match && deliveryPackages.includes(match[1]);
}
// HEAD is the parent revision while validating an uncommitted stage. Hash the
// actual visual source and data as well, so that distinction stays explicit.
const visualFiles = [
  ...new Set(
    execFileSync(
      'git',
      [
        'ls-files',
        '-co',
        '--exclude-standard',
        '--',
        'lib',
        'app',
        'components',
        'public/data',
        'public/textures',
        'public/materials',
        'public/models',
        'package.json',
        'package-lock.json',
        'vite.config.ts',
        'tools/serve-visual-qa.mjs',
        'tools/visual-qa-server-policy.mjs',
        'tools/assets/offline-handoff/manifest.json',
        'tools/assets/role-materials/exports/*.glb',
        'tools/assets/architecture-expansion/assets/*.glb',
        'tools/assets/citizen/runtime-reference/*.glb',
        'tools/assets/vegetation-runtime-candidate/manifest.json',
        'tools/assets/vegetation_ground/maps/leaf_mip_*.png',
        ...deliveryPackages.flatMap((name) => [
          `tools/assets/${name}/manifest.json`,
          `tools/assets/${name}/exports`,
        ]),
      ],
      { encoding: 'utf8' },
    )
      .trim()
      .split('\n'),
  ),
].sort();
const digest = createHash('sha256');
for (const file of visualFiles) {
  digest.update(file + '\0');
  digest.update(await readFile(file));
}
const sourceFingerprint = digest.digest('hex');
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.geojson': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${port}`);
    // Offline study assets are available only on this local QA server. Keep
    // unaccepted models out of public/ and out of the production deployment.
    if (req.method === 'GET' && url.pathname.startsWith('/__offline-assets/')) {
      const relative = decodeURIComponent(
        url.pathname.slice('/__offline-assets/'.length),
      );
      if (!isOfflineAssetPath(relative)) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const body = await readFile(resolve('tools/assets', relative));
      res.writeHead(200, {
        'Content-Type': mime[extname(relative)],
        'Cache-Control': 'no-store',
      });
      return res.end(body);
    }
    if (req.method === 'POST' && url.pathname === '/__visual-qa') {
      if (!allowsVisualQaOrigin(req.headers.origin, port)) {
        res.writeHead(403);
        return res.end();
      }
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 24e6) throw new Error('Report too large');
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString());
      if (!/^[a-z0-9-]+$/.test(data.name))
        throw new Error('Invalid report name');
      await writeFile(
        resolve(output, data.name + '.json'),
        JSON.stringify({ revision, sourceFingerprint, ...data.row }, null, 2),
      );
      if (
        typeof data.screenshot === 'string' &&
        data.screenshot.startsWith('data:image/png;base64,')
      )
        await writeFile(
          resolve(output, data.name + '.png'),
          Buffer.from(data.screenshot.slice(22), 'base64'),
        );
      console.log(
        'Saved',
        data.name,
        data.row.fps ? Math.round(data.row.fps) + ' FPS' : '',
      );
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end('{"saved":true}');
    }
    let file = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + sep) && file !== root) {
      res.writeHead(403);
      return res.end();
    }
    if (file === root || (await stat(file).catch(() => null))?.isDirectory())
      file = resolve(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () =>
  console.log(`Visual QA: http://localhost:${port}/ → ` + output),
);
