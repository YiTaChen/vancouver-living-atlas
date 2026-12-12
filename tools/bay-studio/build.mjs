// node tools/bay-studio/build.mjs /path/to/English-Bay-Studio.html
import { build } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const output = process.argv[2];
if (!output?.endsWith('.html')) {
  throw new Error('Supply an output path ending in .html');
}

const input = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const [bundle] = await build({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    lib: {
      entry: fileURLToPath(new URL('app.ts', import.meta.url)),
      name: 'BayStudio',
      formats: ['iife'],
    },
    write: false,
    minify: true,
  },
});
if (bundle.output.length !== 1 || bundle.output[0].type !== 'chunk') {
  throw new Error('Unexpected external Studio assets');
}

const licenses = [
  input('../../LICENSE'),
  input('../../node_modules/three/LICENSE'),
].join('\n\n');
const html = input('index.html')
  .replace('LICENSES', () =>
    licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
  )
  .replace('STUDIO_CODE', () =>
    bundle.output[0].code.replaceAll('</script', '<\\/script'),
  );
writeFileSync(output, html);
console.log('Standalone build', output);
