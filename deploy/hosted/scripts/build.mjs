import './train.mjs';
import { build } from 'esbuild';
import { cp, readFile, readdir, mkdir, rm } from 'node:fs/promises';
import { extname } from 'node:path';
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};
const files = {};
for (const f of await readdir('public'))
  files['/' + f] = [types[extname(f)], (await readFile('public/' + f)).toString('base64')];
await mkdir('dist/server', { recursive: true });
await build({
  entryPoints: ['src/service.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  outfile: 'dist/server/index.js',
  define: { ASSET_DATA: JSON.stringify(files) },
});
await mkdir('dist/.openai', { recursive: true });
try {
  await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
await cp('drizzle', 'dist/drizzle', { recursive: true });
