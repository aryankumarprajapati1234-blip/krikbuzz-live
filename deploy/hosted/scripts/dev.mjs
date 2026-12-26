import { fileURLToPath } from 'node:url';
import './build.mjs';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const flag = (k, def) => (args.includes(k) ? args[args.indexOf(k) + 1] : def);
const wrangler = new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url);
const r = spawnSync(
  process.execPath,
  [
    fileURLToPath(wrangler),
    'dev',
    '--local',
    '--ip',
    flag('--host', '127.0.0.1'),
    '--port',
    flag('--port', process.env.PORT || '5173'),
    '--inspector-port',
    '0',
    '--persist-to',
    '.wrangler/state',
  ],
  { stdio: 'inherit' },
);
process.exit(r.status ?? 1);
